// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.treadmill

import android.os.SystemClock
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.juul.kable.Advertisement
import com.juul.kable.DiscoveredService
import com.juul.kable.Peripheral
import com.juul.kable.Scanner
import com.juul.kable.State
import com.juul.kable.WriteType
import com.juul.kable.characteristicOf
import com.juul.kable.indicate
import com.juul.kable.notify
import com.juul.kable.read
import com.juul.kable.write
import com.juul.kable.writeWithoutResponse
import io.github.lifttracker.app.treadmill.FoundDevice
import io.github.lifttracker.app.treadmill.FoundDevices
import io.github.lifttracker.app.treadmill.treadmillData
import io.github.lifttracker.core.ftms.ControlPoint
import io.github.lifttracker.core.ftms.ControlPointResponse
import io.github.lifttracker.core.ftms.ControlPointResult
import io.github.lifttracker.core.ftms.Ftms
import io.github.lifttracker.core.ftms.InclinationRange
import io.github.lifttracker.core.ftms.MachineData
import io.github.lifttracker.core.ftms.MachineFeatures
import io.github.lifttracker.core.ftms.SpeedEncoding
import io.github.lifttracker.core.ftms.SpeedRange
import io.github.lifttracker.core.ftms.toHex
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt
import kotlin.uuid.Uuid

data class CharacteristicInfo(
    val uuid: String,
    val name: String?,
    val properties: String,
)

data class ServiceInfo(
    val uuid: String,
    val name: String?,
    val characteristics: List<CharacteristicInfo>,
)

enum class ProbePhase { IDLE, SCANNING, CONNECTING, CONNECTED }

data class ProbeState(
    val phase: ProbePhase = ProbePhase.IDLE,
    val devices: List<FoundDevice> = emptyList(),
    val deviceName: String? = null,
    val services: List<ServiceInfo> = emptyList(),
    val features: MachineFeatures? = null,
    val speedRange: SpeedRange? = null,
    val inclinationRange: InclinationRange? = null,
    val live: MachineData? = null,
    val liveRaw: String? = null,
    val notifications: Int = 0,
    val error: String? = null,
    val hasControlPoint: Boolean = false,
    val controlGranted: Boolean = false,
    val targetSpeedMps: Double? = null,
    val targetInclinePercent: Double? = null,
    val lastControlResponse: String? = null,
    val speedTestRunning: Boolean = false,
    val log: List<String> = emptyList(),
)

/**
 * Probe of a Bluetooth fitness machine: lists its GATT services, reads the FTMS feature and
 * range characteristics and shows live Treadmill Data. It writes to the Fitness Machine
 * Control Point only when the user presses one of the control test buttons.
 *
 * Generic exceptions are caught on purpose: the BLE stack throws many types and the probe
 * reports all of them.
 */
@Suppress("TooGenericExceptionCaught", "TooManyFunctions")
class TreadmillProbeViewModel : ViewModel() {
    private val _state = MutableStateFlow(ProbeState())
    val state: StateFlow<ProbeState> = _state.asStateFlow()

    private val found = FoundDevices()
    private var scanJob: Job? = null
    private var connectionJob: Job? = null
    private var peripheral: Peripheral? = null
    private var speedTestJob: Job? = null
    private val controlResponses = MutableSharedFlow<ControlPointResponse>(extraBufferCapacity = RESPONSE_BUFFER)
    private val vendorNotifications = mutableMapOf<String, Int>()
    private var lastDataHex: String? = null
    private var lastDataChangeMs = 0L
    private var lastDataLogMs = 0L
    private val otherData = mutableMapOf<String, OtherData>()
    private val timeFormat = SimpleDateFormat("HH:mm:ss.SSS", Locale.ROOT)

    fun startScan() {
        if (scanJob?.isActive == true) return
        found.clear()
        _state.update { it.copy(phase = ProbePhase.SCANNING, devices = emptyList(), error = null) }
        log("Scan started")
        scanJob =
            viewModelScope.launch {
                try {
                    Scanner().advertisements.collect { onAdvertisement(it) }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    fail("Scan failed", e)
                }
            }
    }

    fun stopScan() {
        scanJob?.cancel()
        scanJob = null
        if (_state.value.phase == ProbePhase.SCANNING) _state.update { it.copy(phase = ProbePhase.IDLE) }
    }

    fun connect(device: FoundDevice) {
        val advertisement = found.advertisement(device.id) ?: return
        stopScan()
        disconnect()
        _state.update {
            it.copy(
                phase = ProbePhase.CONNECTING,
                deviceName = device.name ?: device.id,
                error = null,
                services = emptyList(),
                features = null,
                speedRange = null,
                inclinationRange = null,
                live = null,
                liveRaw = null,
                notifications = 0,
                hasControlPoint = false,
                controlGranted = false,
                targetSpeedMps = null,
                targetInclinePercent = null,
                lastControlResponse = null,
                speedTestRunning = false,
            )
        }
        vendorNotifications.clear()
        lastDataHex = null
        otherData.clear()
        log("Connecting to ${device.name ?: "?"} (${device.id}), advertises FTMS: ${device.advertisesFtms}")
        val p = Peripheral(advertisement)
        peripheral = p
        connectionJob =
            viewModelScope.launch {
                try {
                    withTimeout(CONNECT_TIMEOUT_MS) { p.connect() }
                    launch { p.state.collect { s -> if (s is State.Disconnected) onDisconnected(s) } }
                    val services = p.services.filterNotNull().first()
                    onConnected(this, p, services)
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    fail("Connection failed", e)
                    _state.update { it.copy(phase = ProbePhase.IDLE) }
                }
            }
    }

    fun disconnect() {
        connectionJob?.cancel()
        connectionJob = null
        val p = peripheral ?: return
        peripheral = null
        viewModelScope.launch {
            runCatching { p.disconnect() }
            p.close()
        }
        _state.update { it.copy(phase = ProbePhase.IDLE) }
        log("Disconnected by the app")
    }

    /** Plain-text summary of everything found, to share with the developers. */
    fun report(): String =
        with(_state.value) {
            buildString {
                appendLine("liftTracker treadmill probe")
                appendLine("Device: ${deviceName ?: "-"}")
                appendLine()
                appendLine("Services:")
                services.forEach { s ->
                    appendLine("  ${s.uuid} ${s.name ?: ""}")
                    s.characteristics.forEach { c -> appendLine("    ${c.uuid} ${c.name ?: ""} [${c.properties}]") }
                }
                appendLine()
                appendLine("Features: ${features?.features?.joinToString() ?: "-"}")
                appendLine("Target settings: ${features?.targetSettings?.joinToString() ?: "-"}")
                appendLine("Speed range: ${speedRange ?: "-"}")
                appendLine("Inclination range: ${inclinationRange ?: "-"}")
                appendLine("Treadmill Data notifications: $notifications")
                appendLine("Last Treadmill Data: ${liveRaw ?: "-"}")
                appendLine("  $live")
                appendLine()
                appendLine("Log:")
                log.forEach { appendLine("  $it") }
            }
        }

    override fun onCleared() {
        scanJob?.cancel()
        peripheral?.close()
    }

    private fun onAdvertisement(adv: Advertisement) {
        val (device, isNew) = found.add(adv)
        if (isNew && (device.name != null || device.advertisesFtms)) {
            log("Found ${device.name ?: "?"} (${device.id}) rssi ${device.rssi} FTMS: ${device.advertisesFtms}")
        }
        _state.update { it.copy(devices = found.list) }
    }

    private suspend fun onConnected(
        scope: CoroutineScope,
        p: Peripheral,
        services: List<DiscoveredService>,
    ) {
        val infos = services.map { it.toInfo() }
        _state.update { it.copy(phase = ProbePhase.CONNECTED, services = infos) }
        log("Connected: ${infos.size} services")
        infos.forEach { s -> log("Service ${s.uuid} ${s.name ?: ""}: ${s.characteristics.size} characteristics") }
        probeVendorServices(scope, p, services)
        observeOtherData(scope, p, services)
        if (infos.none { it.uuid == Ftms.SERVICE }) {
            log("No Fitness Machine service found")
            return
        }
        readOptional(p, Ftms.FEATURE) { v -> _state.update { it.copy(features = MachineFeatures.parse(v)) } }
        readOptional(p, Ftms.SUPPORTED_SPEED_RANGE) { v -> _state.update { it.copy(speedRange = SpeedRange.parse(v)) } }
        readOptional(p, Ftms.SUPPORTED_INCLINATION_RANGE) { v ->
            _state.update { it.copy(inclinationRange = InclinationRange.parse(v)) }
        }
        readOptional(p, Ftms.TRAINING_STATUS) { }
        observeLogged(scope, p, Ftms.MACHINE_STATUS)
        observeLogged(scope, p, Ftms.TRAINING_STATUS)
        observeTreadmillData(scope, p)
        val hasControlPoint =
            services.any { s ->
                s.serviceUuid == ftmsUuid && s.characteristics.any { it.characteristicUuid == controlPointUuid }
            }
        _state.update { it.copy(hasControlPoint = hasControlPoint) }
        if (hasControlPoint) observeControlPoint(scope, p)
    }

    /** Asks the machine for control. Harmless: it changes nothing on the treadmill. */
    fun requestControl() = sendControl("Request control", ControlPoint.requestControl())

    fun changeSpeed(deltaKmh: Double) {
        val s = _state.value
        val current = s.targetSpeedMps ?: s.live?.speedMps ?: s.speedRange?.minMps ?: 0.0
        var target = (current + deltaKmh / KMH_PER_MPS).coerceAtLeast(0.0)
        s.speedRange?.let { target = target.coerceIn(it.minMps, it.maxMps) }
        _state.update { it.copy(targetSpeedMps = target) }
        sendControl(
            "Set speed %.2f km/h".format(Locale.ROOT, target * KMH_PER_MPS),
            ControlPoint.setTargetSpeed(target),
        )
    }

    fun changeIncline(deltaPercent: Double) {
        val s = _state.value
        val current = s.targetInclinePercent ?: s.live?.inclinationPercent ?: 0.0
        var target = current + deltaPercent
        s.inclinationRange?.let { target = target.coerceIn(it.minPercent, it.maxPercent) }
        _state.update { it.copy(targetInclinePercent = target) }
        sendControl("Set incline %.1f %%".format(Locale.ROOT, target), ControlPoint.setTargetInclination(target))
    }

    fun startBelt() = sendControl("Start or resume", ControlPoint.startOrResume())

    fun stopBelt() = sendControl("Stop", ControlPoint.stop())

    /**
     * Tries Set Target Speed in several ways, one at a time, and logs the machine's answer and
     * the belt speed after each attempt. Every attempt asks for the current belt speed or
     * 0.1 km/h more, so a variant that works moves the belt by one small step only.
     */
    fun runSpeedTest() {
        val p = peripheral ?: return
        if (speedTestJob?.isActive == true) return
        val liveKmh = (_state.value.live?.speedMps ?: 0.0) * KMH_PER_MPS
        if (liveKmh <= 0.0) {
            log("Speed test: start the belt first")
            return
        }
        if (SystemClock.elapsedRealtime() - lastDataChangeMs > STALE_DATA_MS) {
            log("Speed test: Treadmill Data has not changed for a while, the belt is probably stopped")
            return
        }
        val base = (liveKmh * TENTHS_PER_KMH).roundToInt() / TENTHS_PER_KMH
        val up = base + SPEED_TEST_STEP_KMH
        val attempts =
            listOf(
                SpeedAttempt("standard, write with response", SpeedEncoding.STANDARD, up, WriteType.WithResponse),
                SpeedAttempt(
                    "standard, write without response",
                    SpeedEncoding.STANDARD,
                    base,
                    WriteType.WithoutResponse,
                ),
                SpeedAttempt("request control, then standard", SpeedEncoding.STANDARD, up, requestControlFirst = true),
                SpeedAttempt("standard, current speed", SpeedEncoding.STANDARD, base),
                SpeedAttempt("variant ${SpeedEncoding.TENTHS_U16.label}", SpeedEncoding.TENTHS_U16, up),
                SpeedAttempt("variant ${SpeedEncoding.TENTHS_U8.label}", SpeedEncoding.TENTHS_U8, base),
                SpeedAttempt(
                    "variant ${SpeedEncoding.HUNDREDTHS_BIG_ENDIAN.label}",
                    SpeedEncoding.HUNDREDTHS_BIG_ENDIAN,
                    up,
                ),
            )
        speedTestJob =
            viewModelScope.launch {
                _state.update { it.copy(speedTestRunning = true) }
                log("Speed test started, belt at %.1f km/h".format(Locale.ROOT, base))
                try {
                    val results = attempts.map { a -> "${a.name}: ${speedAttempt(p, a)}" }
                    log("Speed test summary:")
                    results.forEach { log("  $it") }
                } finally {
                    _state.update { it.copy(speedTestRunning = false) }
                }
            }
    }

    private suspend fun speedAttempt(
        p: Peripheral,
        attempt: SpeedAttempt,
    ): String {
        val cp = characteristicOf(ftmsUuid, controlPointUuid)
        val request = attempt.encoding.encode(attempt.targetKmh)
        val result =
            try {
                if (attempt.requestControlFirst) p.write(cp, ControlPoint.requestControl(), WriteType.WithResponse)
                log(
                    "Speed test '%s' %.1f km/h -> %s (%s)".format(
                        Locale.ROOT,
                        attempt.name,
                        attempt.targetKmh,
                        request.toHex(),
                        attempt.writeType.name,
                    ),
                )
                coroutineScope {
                    val answer =
                        async(start = CoroutineStart.UNDISPATCHED) {
                            withTimeoutOrNull(RESPONSE_TIMEOUT_MS) {
                                controlResponses.first { it.requestOp == ControlPoint.OP_SET_TARGET_SPEED }
                            }
                        }
                    p.write(cp, request, attempt.writeType)
                    answer
                        .await()
                        ?.result
                        ?.name
                        ?.lowercase() ?: "no answer"
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                "write failed (${e.describe()})"
            }
        delay(SETTLE_MS)
        val beltKmh = (_state.value.live?.speedMps ?: 0.0) * KMH_PER_MPS
        return "%s, belt then at %.2f km/h".format(Locale.ROOT, result, beltKmh)
    }

    /**
     * Logs what non-standard (vendor) services send: reads every readable characteristic once
     * and logs notifications. It writes nothing, so it cannot change the machine.
     */
    private suspend fun probeVendorServices(
        scope: CoroutineScope,
        p: Peripheral,
        services: List<DiscoveredService>,
    ) {
        services
            .filterNot { it.serviceUuid.toString().endsWith(BLUETOOTH_BASE_SUFFIX) }
            .flatMap { it.characteristics }
            .forEach { c ->
                val id = c.characteristicUuid.toString()
                if (c.properties.read) {
                    try {
                        log("Read vendor $id: ${p.read(c).toHex()}")
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        log("Read vendor $id failed: ${e.describe()}")
                    }
                }
                if (c.properties.notify || c.properties.indicate) {
                    scope.launch {
                        try {
                            p.observe(c).collect { v -> onVendorNotification(id, v) }
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: Exception) {
                            log("Observe vendor $id failed: ${e.describe()}")
                        }
                    }
                }
            }
    }

    private fun onVendorNotification(
        id: String,
        value: ByteArray,
    ) {
        val count = (vendorNotifications[id] ?: 0) + 1
        vendorNotifications[id] = count
        if (count <= LOGGED_VENDOR_NOTIFICATIONS || count % LOG_EVERY == 0) {
            log("Vendor $id #$count: ${value.toHex()}")
        }
    }

    private fun sendControl(
        what: String,
        request: ByteArray,
    ) {
        val p = peripheral ?: return
        log("$what -> ${request.toHex()}")
        viewModelScope.launch {
            try {
                p.write(characteristicOf(ftmsUuid, controlPointUuid), request, WriteType.WithResponse)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                log("$what failed: ${e.describe()}")
                _state.update { it.copy(lastControlResponse = "$what: ${e.describe()}") }
            }
        }
    }

    private fun observeControlPoint(
        scope: CoroutineScope,
        p: Peripheral,
    ) {
        scope.launch {
            try {
                p.observe(characteristicOf(ftmsUuid, controlPointUuid)).collect { v ->
                    val response = ControlPointResponse.parse(v)
                    log("Control Point: ${v.toHex()} $response")
                    if (response != null) {
                        onControlResponse(response)
                        controlResponses.tryEmit(response)
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                log("Observe Control Point failed: ${e.describe()}")
            }
        }
    }

    private fun onControlResponse(response: ControlPointResponse) {
        val op = "0x%02x".format(response.requestOp)
        _state.update {
            it.copy(
                controlGranted =
                    it.controlGranted ||
                        (
                            response.requestOp == ControlPoint.OP_REQUEST_CONTROL &&
                                response.result == ControlPointResult.SUCCESS
                        ),
                lastControlResponse = "$op: ${response.result.name.lowercase()}",
            )
        }
    }

    private suspend fun readOptional(
        p: Peripheral,
        characteristic: String,
        onValue: (ByteArray) -> Unit,
    ) {
        val name = Ftms.nameOf(characteristic)
        try {
            val value = p.read(characteristicOf(ftmsUuid, Uuid.parse(characteristic)))
            log("Read $name: ${value.toHex()}")
            onValue(value)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            log("Read $name failed: ${e.describe()}")
        }
    }

    private fun observeLogged(
        scope: CoroutineScope,
        p: Peripheral,
        characteristic: String,
    ) {
        val name = Ftms.nameOf(characteristic)
        scope.launch {
            try {
                p.observe(characteristicOf(ftmsUuid, Uuid.parse(characteristic))).collect { v ->
                    log("$name: ${v.toHex()}")
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                log("Observe $name failed: ${e.describe()}")
            }
        }
    }

    private fun observeTreadmillData(
        scope: CoroutineScope,
        p: Peripheral,
    ) {
        scope.launch {
            try {
                p.treadmillData().collect(::onTreadmillData)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                log("Observe Treadmill Data failed: ${e.describe()}")
            }
        }
    }

    /** The data of other cardio machines and cycling sensors, only written to the log. */
    private fun observeOtherData(
        scope: CoroutineScope,
        p: Peripheral,
        services: List<DiscoveredService>,
    ) {
        services
            .flatMap { it.characteristics }
            .filter { it.characteristicUuid.toString() in OTHER_DATA }
            .forEach { c ->
                val name = Ftms.nameOf(c.characteristicUuid.toString())
                scope.launch {
                    try {
                        p.observe(c).collect { v -> onOtherData(name.orEmpty(), v) }
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        log("Observe $name failed: ${e.describe()}")
                    }
                }
            }
    }

    /** As for Treadmill Data: the first notifications, then a change at most every ten seconds. */
    private fun onOtherData(
        name: String,
        value: ByteArray,
    ) {
        val hex = value.toHex()
        val data = otherData.getOrPut(name) { OtherData() }
        data.count++
        val now = SystemClock.elapsedRealtime()
        val changed = hex != data.loggedHex
        if (data.count <= LOGGED_NOTIFICATIONS || (changed && now - data.loggedMs >= DATA_LOG_INTERVAL_MS)) {
            data.loggedMs = now
            data.loggedHex = hex
            log("$name #${data.count}: $hex")
        }
    }

    private fun onTreadmillData(value: ByteArray) {
        val hex = value.toHex()
        val count = _state.value.notifications + 1
        // A running belt changes the elapsed time every second; a stopped one may keep sending
        // the same value. Log the first notifications, then a change at most every ten seconds.
        val now = SystemClock.elapsedRealtime()
        val changed = hex != lastDataHex
        if (changed) lastDataChangeMs = now
        lastDataHex = hex
        if (count <= LOGGED_NOTIFICATIONS || (changed && now - lastDataLogMs >= DATA_LOG_INTERVAL_MS)) {
            lastDataLogMs = now
            log("Treadmill Data #$count: $hex")
        }
        val parsed =
            try {
                MachineData.parse(value)
            } catch (e: IllegalArgumentException) {
                log("Treadmill Data #$count not parsed: ${e.message}")
                null
            }
        _state.update { it.copy(live = parsed ?: it.live, liveRaw = hex, notifications = count) }
    }

    private fun onDisconnected(state: State.Disconnected) {
        if (_state.value.phase == ProbePhase.IDLE) return
        log("Disconnected: $state")
        _state.update { it.copy(phase = ProbePhase.IDLE, error = "Disconnected") }
    }

    private fun fail(
        what: String,
        e: Exception,
    ) {
        log("$what: ${e.describe()}")
        _state.update { it.copy(phase = ProbePhase.IDLE, error = "$what: ${e.describe()}") }
    }

    private fun log(line: String) {
        val stamped = "${timeFormat.format(Date())} $line"
        _state.update { it.copy(log = (it.log + stamped).takeLast(MAX_LOG_LINES)) }
    }

    private fun Exception.describe() = "${javaClass.simpleName}: ${message ?: ""}"

    private fun DiscoveredService.toInfo(): ServiceInfo {
        val uuid = serviceUuid.toString()
        return ServiceInfo(
            uuid = uuid,
            name = Ftms.nameOf(uuid),
            characteristics =
                characteristics.map { c ->
                    val cu = c.characteristicUuid.toString()
                    val props =
                        listOfNotNull(
                            "read".takeIf { c.properties.read },
                            "write".takeIf { c.properties.write },
                            "write-no-resp".takeIf { c.properties.writeWithoutResponse },
                            "notify".takeIf { c.properties.notify },
                            "indicate".takeIf { c.properties.indicate },
                        ).joinToString(", ")
                    CharacteristicInfo(cu, Ftms.nameOf(cu), props)
                },
        )
    }

    private companion object {
        const val CONNECT_TIMEOUT_MS = 20_000L
        const val MAX_LOG_LINES = 300
        const val LOGGED_NOTIFICATIONS = 10
        const val LOG_EVERY = 50
        const val KMH_PER_MPS = 3.6
        const val TENTHS_PER_KMH = 10.0
        const val SPEED_TEST_STEP_KMH = 0.1
        const val RESPONSE_TIMEOUT_MS = 1_500L
        const val SETTLE_MS = 1_500L
        const val STALE_DATA_MS = 3_000L
        const val DATA_LOG_INTERVAL_MS = 10_000L
        const val RESPONSE_BUFFER = 16
        const val LOGGED_VENDOR_NOTIFICATIONS = 20
        const val BLUETOOTH_BASE_SUFFIX = "-0000-1000-8000-00805f9b34fb"
        val ftmsUuid = Uuid.parse(Ftms.SERVICE)
        val controlPointUuid = Uuid.parse(Ftms.CONTROL_POINT)
        val OTHER_DATA =
            setOf(
                Ftms.CROSS_TRAINER_DATA,
                Ftms.STEP_CLIMBER_DATA,
                Ftms.STAIR_CLIMBER_DATA,
                Ftms.ROWER_DATA,
                Ftms.INDOOR_BIKE_DATA,
                Ftms.CYCLING_POWER_MEASUREMENT,
                Ftms.CSC_MEASUREMENT,
            )
    }
}

private class OtherData(
    var count: Int = 0,
    var loggedMs: Long = 0,
    var loggedHex: String? = null,
)

private data class SpeedAttempt(
    val name: String,
    val encoding: SpeedEncoding,
    val targetKmh: Double,
    val writeType: WriteType = WriteType.WithResponse,
    val requestControlFirst: Boolean = false,
)
