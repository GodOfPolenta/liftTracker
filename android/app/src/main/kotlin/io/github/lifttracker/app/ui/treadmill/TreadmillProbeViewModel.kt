// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.treadmill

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
import io.github.lifttracker.core.ftms.ControlPoint
import io.github.lifttracker.core.ftms.ControlPointResponse
import io.github.lifttracker.core.ftms.ControlPointResult
import io.github.lifttracker.core.ftms.Ftms
import io.github.lifttracker.core.ftms.InclinationRange
import io.github.lifttracker.core.ftms.MachineFeatures
import io.github.lifttracker.core.ftms.SpeedRange
import io.github.lifttracker.core.ftms.TreadmillData
import io.github.lifttracker.core.ftms.toHex
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.uuid.Uuid

data class FoundDevice(
    val id: String,
    val name: String?,
    val rssi: Int,
    val advertisesFtms: Boolean,
)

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
    val live: TreadmillData? = null,
    val liveRaw: String? = null,
    val notifications: Int = 0,
    val error: String? = null,
    val hasControlPoint: Boolean = false,
    val controlGranted: Boolean = false,
    val targetSpeedMps: Double? = null,
    val targetInclinePercent: Double? = null,
    val lastControlResponse: String? = null,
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

    private val advertisements = mutableMapOf<String, Advertisement>()
    private var scanJob: Job? = null
    private var connectionJob: Job? = null
    private var peripheral: Peripheral? = null
    private val timeFormat = SimpleDateFormat("HH:mm:ss.SSS", Locale.ROOT)

    fun startScan() {
        if (scanJob?.isActive == true) return
        advertisements.clear()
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
        val advertisement = advertisements[device.id] ?: return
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
            )
        }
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
        val id = adv.identifier.toString()
        val name = adv.name ?: adv.peripheralName
        val ftms = ftmsUuid in adv.uuids
        val isNew = id !in advertisements
        advertisements[id] = adv
        if (isNew && (name != null || ftms)) log("Found ${name ?: "?"} ($id) rssi ${adv.rssi} FTMS: $ftms")
        _state.update { s ->
            val device = FoundDevice(id, name, adv.rssi, ftms)
            val others = s.devices.filterNot { it.id == id }
            val devices =
                (others + device)
                    .filter { it.name != null || it.advertisesFtms }
                    .sortedWith(compareByDescending<FoundDevice> { it.advertisesFtms }.thenByDescending { it.rssi })
            s.copy(devices = devices)
        }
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
                    if (response != null) onControlResponse(response)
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
                p.observe(characteristicOf(ftmsUuid, Uuid.parse(Ftms.TREADMILL_DATA))).collect(::onTreadmillData)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                log("Observe Treadmill Data failed: ${e.describe()}")
            }
        }
    }

    private fun onTreadmillData(value: ByteArray) {
        val hex = value.toHex()
        val count = _state.value.notifications + 1
        // Log the first notifications and then one in fifty, so the log stays short.
        if (count <= LOGGED_NOTIFICATIONS || count % LOG_EVERY == 0) log("Treadmill Data #$count: $hex")
        val parsed =
            try {
                TreadmillData.parse(value)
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
        val ftmsUuid = Uuid.parse(Ftms.SERVICE)
        val controlPointUuid = Uuid.parse(Ftms.CONTROL_POINT)
    }
}
