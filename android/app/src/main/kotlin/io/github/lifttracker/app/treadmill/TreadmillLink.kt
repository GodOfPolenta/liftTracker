// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import com.juul.kable.Advertisement
import com.juul.kable.Peripheral
import com.juul.kable.State
import com.juul.kable.WriteType
import com.juul.kable.characteristicOf
import io.github.lifttracker.core.ftms.ControlPointResponse
import io.github.lifttracker.core.ftms.Ftms
import io.github.lifttracker.core.ftms.InclinationRange
import io.github.lifttracker.core.ftms.MachineFeatures
import io.github.lifttracker.core.ftms.TargetSetting
import io.github.lifttracker.core.ftms.TreadmillData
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

/** One treadmill the app can connect to, again and again. */
interface TreadmillLink {
    val name: String?

    /** The Bluetooth identifier. */
    val id: String? get() = null

    /** Commands of the current connection, known once connected; null when the machine takes none. */
    val control: TreadmillControl? get() = null

    /**
     * Connects, calls [onConnected] and then [onData] for every notification, and returns when
     * the link drops. Throws when it cannot connect.
     */
    suspend fun run(
        onConnected: () -> Unit,
        onData: (TreadmillData) -> Unit,
    )
}

class KableTreadmillLink(
    private val advertisement: Advertisement,
    override val name: String?,
) : TreadmillLink {
    override val id: String = advertisement.identifier.toString()

    override var control: TreadmillControl? = null
        private set

    override suspend fun run(
        onConnected: () -> Unit,
        onData: (TreadmillData) -> Unit,
    ) {
        val peripheral = Peripheral(advertisement)
        try {
            withTimeout(CONNECT_TIMEOUT_MS) { peripheral.connect() }
            coroutineScope {
                // Reads and the subscription come first, one after the other.
                control = openControl(peripheral, this)
                val data =
                    launch {
                        peripheral.treadmillData().collect { value -> parse(value)?.let(onData) }
                    }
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

    /** Null without a control point that can be listened to. */
    private suspend fun openControl(
        peripheral: Peripheral,
        scope: CoroutineScope,
    ): TreadmillControl? {
        val services = withTimeoutOrNull(SETUP_TIMEOUT_MS) { peripheral.services.filterNotNull().first() }
        val hasControlPoint =
            services.orEmpty().any { service ->
                service.serviceUuid == ftms &&
                    service.characteristics.any { it.characteristicUuid == controlPoint }
            }
        if (!hasControlPoint) return null
        val range = inclinationRange(peripheral)
        val responses = MutableSharedFlow<ControlPointResponse>(extraBufferCapacity = RESPONSE_BUFFER)
        val subscribed = CompletableDeferred<Unit>()
        val indications = scope.launch { listen(peripheral, subscribed, responses) }
        if (withTimeoutOrNull(SETUP_TIMEOUT_MS) { subscribed.await() } == null) {
            indications.cancel()
            return null
        }
        val characteristic = characteristicOf(ftms, controlPoint)
        return FtmsControl(range, responses) { peripheral.write(characteristic, it, WriteType.WithResponse) }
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

    /** Null when the machine does not say that it accepts a target incline within a usable range. */
    @Suppress("TooGenericExceptionCaught", "SwallowedException")
    private suspend fun inclinationRange(peripheral: Peripheral): InclinationRange? =
        try {
            val features = MachineFeatures.parse(read(peripheral, Ftms.FEATURE))
            if (TargetSetting.INCLINATION in features.targetSettings) {
                InclinationRange
                    .parse(read(peripheral, Ftms.SUPPORTED_INCLINATION_RANGE))
                    .takeIf { it.incrementPercent > 0 && it.maxPercent > 0 && it.maxPercent > it.minPercent }
            } else {
                null
            }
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
    private fun parse(value: ByteArray): TreadmillData? =
        try {
            TreadmillData.parse(value)
        } catch (_: IllegalArgumentException) {
            null
        }

    private companion object {
        const val CONNECT_TIMEOUT_MS = 20_000L
        const val DISCONNECT_TIMEOUT_MS = 5_000L
        const val SETUP_TIMEOUT_MS = 5_000L
        const val RESPONSE_BUFFER = 16
        val ftms = Uuid.parse(Ftms.SERVICE)
        val controlPoint = Uuid.parse(Ftms.CONTROL_POINT)
    }
}
