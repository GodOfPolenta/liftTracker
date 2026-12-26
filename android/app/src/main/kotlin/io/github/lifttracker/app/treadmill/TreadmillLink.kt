// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import android.os.SystemClock
import com.juul.kable.Advertisement
import com.juul.kable.Peripheral
import com.juul.kable.State
import com.juul.kable.WriteType
import com.juul.kable.characteristicOf
import io.github.lifttracker.core.ftms.ControlPointResponse
import io.github.lifttracker.core.ftms.CrankCadence
import io.github.lifttracker.core.ftms.CscMeasurement
import io.github.lifttracker.core.ftms.CyclingPowerMeasurement
import io.github.lifttracker.core.ftms.Ftms
import io.github.lifttracker.core.ftms.FtmsDataCharacteristic
import io.github.lifttracker.core.ftms.InclinationRange
import io.github.lifttracker.core.ftms.MachineData
import io.github.lifttracker.core.ftms.MachineFeatures
import io.github.lifttracker.core.ftms.MachineKind
import io.github.lifttracker.core.ftms.ResistanceRange
import io.github.lifttracker.core.ftms.TargetSetting
import io.github.lifttracker.core.ftms.scaledLevel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.uuid.Uuid

/** One cardio machine the app can connect to, again and again. */
interface TreadmillLink {
    val name: String?

    /** The Bluetooth identifier. */
    val id: String? get() = null

    /** Known once connected. */
    val kind: MachineKind get() = MachineKind.TREADMILL

    /** Known once connected: `ftms`, `cycling_power` or `cycling_cadence`. */
    val protocol: String get() = "ftms"

    /** Commands of the current connection, known once connected; null when the machine takes none. */
    val control: TreadmillControl? get() = null

    /**
     * Connects, calls [onConnected] and then [onData] for every notification, and returns when
     * the link drops. Throws when it cannot connect.
     */
    suspend fun run(
        onConnected: () -> Unit,
        onData: (MachineData) -> Unit,
    )
}

@Suppress("TooManyFunctions")
class KableTreadmillLink(
    private val advertisement: Advertisement,
    override val name: String?,
    private val elapsedMs: () -> Long = SystemClock::elapsedRealtime,
) : TreadmillLink {
    override val id: String = advertisement.identifier.toString()

    override var control: TreadmillControl? = null
        private set

    override var kind = MachineKind.TREADMILL
        private set

    override var protocol = PROTOCOL_FTMS
        private set

    override suspend fun run(
        onConnected: () -> Unit,
        onData: (MachineData) -> Unit,
    ) {
        val peripheral = Peripheral(advertisement)
        try {
            withTimeout(CONNECT_TIMEOUT_MS) { peripheral.connect() }
            coroutineScope {
                // Reads and the subscription come first, one after the other.
                val source = open(peripheral, this)
                val data = launch { source(onData) }
                onConnected()
                peripheral.state.first { it is State.Disconnected }
                data.cancel()
                coroutineContext.cancelChildren()
            }
        } finally {
            control = null
            withContext(NonCancellable) {
                withTimeoutOrNull(DISCONNECT_TIMEOUT_MS) { peripheral.disconnect() }
                peripheral.close()
            }
        }
    }

    /**
     * Takes the first service the machine has (docs/cardio-machines.md), sets [kind], [protocol] and
     * [control], and returns what follows its data.
     */
    private suspend fun open(
        peripheral: Peripheral,
        scope: CoroutineScope,
    ): suspend ((MachineData) -> Unit) -> Unit {
        val services =
            withTimeoutOrNull(SETUP_TIMEOUT_MS) { peripheral.services.filterNotNull().first() }.orEmpty()

        fun characteristics(service: Uuid) =
            services
                .filter { it.serviceUuid == service }
                .flatMap { it.characteristics }
                .map { it.characteristicUuid }

        val fitness = characteristics(ftms)
        val advertised = FtmsDataCharacteristic.advertisedKinds(advertisement.serviceData(ftms))
        val chosen = FtmsDataCharacteristic.choose(advertised, fitness.mapTo(mutableSetOf()) { it.toString() })
        if (chosen == null) {
            if (Uuid.parse(Ftms.CYCLING_POWER_MEASUREMENT) in characteristics(cyclingPower)) {
                return cyclingPower(peripheral)
            }
            if (Uuid.parse(Ftms.CSC_MEASUREMENT) in characteristics(cyclingCadence)) {
                return cyclingCadence(peripheral)
            }
        }
        val source = chosen ?: FtmsDataCharacteristic.TREADMILL
        kind = source.kind
        protocol = PROTOCOL_FTMS
        // Also without a control for it: it tells a level reported ten times too high.
        val levels =
            if (kind != MachineKind.TREADMILL && Uuid.parse(Ftms.SUPPORTED_RESISTANCE_RANGE) in fitness) {
                optional { ResistanceRange.parse(read(peripheral, Ftms.SUPPORTED_RESISTANCE_RANGE)) }
                    ?.takeIf { it.isUsable }
            } else {
                null
            }
        control = if (controlPoint in fitness) openControl(peripheral, scope, levels) else null
        return { onData ->
            peripheral
                .observe(characteristicOf(ftms, Uuid.parse(source.uuid)))
                .collect { value -> parse(source.parse, value)?.let { onData(scaled(it, levels)) } }
        }
    }

    private fun scaled(
        data: MachineData,
        levels: ResistanceRange?,
    ) = data.copy(resistanceLevel = data.resistanceLevel?.let { scaledLevel(it, levels) })

    private fun cyclingPower(peripheral: Peripheral): suspend ((MachineData) -> Unit) -> Unit {
        kind = MachineKind.BIKE
        protocol = "cycling_power"
        control = null
        val crank = CrankCadence()
        return { onData ->
            peripheral
                .observe(characteristicOf(cyclingPower, Uuid.parse(Ftms.CYCLING_POWER_MEASUREMENT)))
                .collect { value ->
                    parse(CyclingPowerMeasurement::parse, value)?.let { measured ->
                        val cadence = measured.crank?.let { crank.update(it, elapsedMs()) }
                        onData(MachineData(powerOutputW = measured.powerW, cadencePerMin = cadence))
                    }
                }
        }
    }

    private fun cyclingCadence(peripheral: Peripheral): suspend ((MachineData) -> Unit) -> Unit {
        kind = MachineKind.BIKE
        protocol = "cycling_cadence"
        control = null
        val crank = CrankCadence()
        return { onData ->
            peripheral
                .observe(characteristicOf(cyclingCadence, Uuid.parse(Ftms.CSC_MEASUREMENT)))
                .collect { value ->
                    // A sensor that counts only the wheel gives nothing.
                    val counted = parse(CscMeasurement::parse, value)?.crank
                    counted?.let { crank.update(it, elapsedMs()) }?.let { onData(MachineData(cadencePerMin = it)) }
                }
        }
    }

    /**
     * Null without a control point that can be listened to, and on a machine other than a treadmill
     * without a resistance to set. Nothing is written here.
     */
    private suspend fun openControl(
        peripheral: Peripheral,
        scope: CoroutineScope,
        levels: ResistanceRange?,
    ): TreadmillControl? {
        val treadmill = kind == MachineKind.TREADMILL
        val incline = if (treadmill) inclinationRange(peripheral) else null
        val resistance = levels?.takeIf { accepts(peripheral, TargetSetting.RESISTANCE) }
        if (!treadmill && resistance == null) return null
        val responses = MutableSharedFlow<ControlPointResponse>(extraBufferCapacity = RESPONSE_BUFFER)
        val subscribed = CompletableDeferred<Unit>()
        val indications = scope.launch { listen(peripheral, subscribed, responses) }
        if (withTimeoutOrNull(SETUP_TIMEOUT_MS) { subscribed.await() } == null) {
            indications.cancel()
            return null
        }
        val characteristic = characteristicOf(ftms, controlPoint)
        return FtmsControl(incline, responses, resistance) {
            peripheral.write(characteristic, it, WriteType.WithResponse)
        }
    }

    @Suppress("TooGenericExceptionCaught", "SwallowedException")
    private suspend fun listen(
        peripheral: Peripheral,
        subscribed: CompletableDeferred<Unit>,
        responses: MutableSharedFlow<ControlPointResponse>,
    ) {
        try {
            peripheral
                .observe(characteristicOf(ftms, controlPoint)) { subscribed.complete(Unit) }
                .collect { value -> ControlPointResponse.parse(value)?.let(responses::tryEmit) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // Without indications every command times out, which turns the control off.
        }
    }

    private suspend fun accepts(
        peripheral: Peripheral,
        setting: TargetSetting,
    ) = optional { MachineFeatures.parse(read(peripheral, Ftms.FEATURE)) }?.targetSettings?.contains(setting) == true

    /** Null when the machine does not say that it accepts a target incline within a usable range. */
    private suspend fun inclinationRange(peripheral: Peripheral): InclinationRange? =
        if (accepts(peripheral, TargetSetting.INCLINATION)) {
            optional { InclinationRange.parse(read(peripheral, Ftms.SUPPORTED_INCLINATION_RANGE)) }
                ?.takeIf { it.incrementPercent > 0 && it.maxPercent > 0 && it.maxPercent > it.minPercent }
        } else {
            null
        }

    /** Null when reading or understanding the value fails. */
    @Suppress("TooGenericExceptionCaught", "SwallowedException")
    private suspend fun <T> optional(block: suspend () -> T): T? =
        try {
            block()
        } catch (e: CancellationException) {
            // A read that timed out is a cancellation too.
            currentCoroutineContext().ensureActive()
            null
        } catch (e: Exception) {
            null
        }

    private suspend fun read(
        peripheral: Peripheral,
        characteristic: String,
    ) = withTimeout(SETUP_TIMEOUT_MS) { peripheral.read(characteristicOf(ftms, Uuid.parse(characteristic))) }

    /** A notification shorter than its flags say is dropped. */
    private fun <T> parse(
        parser: (ByteArray) -> T,
        value: ByteArray,
    ): T? =
        try {
            parser(value)
        } catch (_: IllegalArgumentException) {
            null
        }

    private companion object {
        const val CONNECT_TIMEOUT_MS = 20_000L
        const val DISCONNECT_TIMEOUT_MS = 5_000L
        const val SETUP_TIMEOUT_MS = 5_000L
        const val RESPONSE_BUFFER = 16
        const val PROTOCOL_FTMS = "ftms"
        val cyclingPower = Uuid.parse(Ftms.CYCLING_POWER_SERVICE)
        val cyclingCadence = Uuid.parse(Ftms.CYCLING_SPEED_CADENCE_SERVICE)
        val ftms = Uuid.parse(Ftms.SERVICE)
        val controlPoint = Uuid.parse(Ftms.CONTROL_POINT)
    }
}
