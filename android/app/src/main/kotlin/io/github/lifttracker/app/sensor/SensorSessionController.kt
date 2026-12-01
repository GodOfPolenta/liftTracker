// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.sensor

import android.content.Context
import android.os.SystemClock
import com.juul.kable.Advertisement
import com.juul.kable.Peripheral
import com.juul.kable.Scanner
import io.github.lifttracker.app.db.RecordingDao
import io.github.lifttracker.app.db.RecordingEntity
import io.github.lifttracker.app.sync.RecordingUploadWorker
import io.github.lifttracker.app.sync.SyncStore
import io.github.lifttracker.core.id.UuidV7
import io.github.lifttracker.core.recording.CreatedBy
import io.github.lifttracker.core.recording.Mounting
import io.github.lifttracker.core.recording.PhoneClock
import io.github.lifttracker.core.recording.RecordedSensor
import io.github.lifttracker.core.recording.RecordingArchive
import io.github.lifttracker.core.recording.RecordingMeta
import io.github.lifttracker.core.recording.RecordingStats
import io.github.lifttracker.core.recording.RecordingWriter
import io.github.lifttracker.core.recording.SensorConfigValues
import io.github.lifttracker.core.recording.StatusLine
import io.github.lifttracker.core.sensor.DataPacket
import io.github.lifttracker.core.sensor.DeviceKind
import io.github.lifttracker.core.sensor.RoleCode
import io.github.lifttracker.core.sensor.SensorProtocol
import io.github.lifttracker.core.sensor.SensorState
import io.github.lifttracker.core.sensor.SensorStatus
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.File
import java.security.MessageDigest
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import kotlin.math.sqrt
import kotlin.uuid.Uuid

data class FoundSensor(
    val id: String,
    val label: String,
    val rssi: Int,
)

data class SavedRecording(
    val file: File,
    val sizeKb: Long,
    /** `recording_id` read from `meta.json` inside the zip; null when the file is not a readable recording. */
    val id: String? = null,
)

enum class SessionPhase { IDLE, SCANNING, CONNECTING, CONNECTED, RECORDING, SAVING }

data class SessionState(
    val phase: SessionPhase = SessionPhase.IDLE,
    val found: List<FoundSensor> = emptyList(),
    val sensorName: String? = null,
    val status: SensorStatus? = null,
    val config: StreamConfig? = null,
    val role: Int = RoleCode.LEFT_WRIST,
    val bestRttMs: Double? = null,
    val samples: Long = 0,
    val samplesLost: Long = 0,
    val packets: Long = 0,
    val elapsedS: Long = 0,
    val sets: Int = 0,
    val inSet: Boolean = false,
    val exercise: String = "",
    /** Id of the recording being written (or saved), and the workout it is linked to. */
    val recordingId: String? = null,
    val workoutId: String? = null,
    /** Last seconds of |acceleration| in g and |rotation rate| in rad/s, for the live chart. */
    val accelG: List<Float> = emptyList(),
    val gyroRadS: List<Float> = emptyList(),
    val recordings: List<SavedRecording> = emptyList(),
    val error: String? = null,
)

/**
 * App-scoped session with one liftTracker sensor (the watch for now): connects, synchronises
 * its clock and records the raw stream to a `.lt-rec.zip` file (`docs/recording-format.md`),
 * with set start and end marks. It outlives the screens; a finished recording is linked to
 * its workout through a `recording` row.
 */
@Suppress("TooManyFunctions", "TooGenericExceptionCaught", "LargeClass")
class SensorSessionController(
    private val context: Context,
    private val scope: CoroutineScope,
    private val recordingDao: RecordingDao,
    private val sync: SyncStore,
) {
    private val _state = MutableStateFlow(SessionState())
    val state: StateFlow<SessionState> = _state.asStateFlow()

    private val advertisements = mutableMapOf<String, Advertisement>()
    private var scanJob: Job? = null
    private var connectionJob: Job? = null
    private var recordingJob: Job? = null
    private var peripheral: Peripheral? = null
    private var link: SensorLink? = null
    private var hardwareId: String = ""
    private var writer: RecordingWriter? = null
    private var recordingId = ""
    private var startedAt: Instant = Instant.EPOCH
    private var startNs = 0L
    private var expectedIndex = 0L
    private var lastSeq = -1
    private val accelWindow = ArrayDeque<Float>()
    private val gyroWindow = ArrayDeque<Float>()

    private val recordingsDir = File(context.filesDir, "recordings")
    private var recordingWorkoutId: String? = null
    private var saveJob: Job? = null

    init {
        refreshRecordings()
    }

    fun startScan() {
        if (scanJob?.isActive == true) return
        advertisements.clear()
        _state.update { it.copy(phase = SessionPhase.SCANNING, found = emptyList(), error = null) }
        scanJob =
            scope.launch {
                try {
                    Scanner { filters { match { services = listOf(serviceUuid) } } }
                        .advertisements
                        .collect(::onAdvertisement)
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    fail(e)
                }
            }
    }

    fun stopScan() {
        scanJob?.cancel()
        scanJob = null
        if (_state.value.phase == SessionPhase.SCANNING) _state.update { it.copy(phase = SessionPhase.IDLE) }
    }

    fun connect(sensor: FoundSensor) {
        val adv = advertisements[sensor.id] ?: return
        stopScan()
        _state.update { it.copy(phase = SessionPhase.CONNECTING, sensorName = sensor.label, error = null) }
        val p = Peripheral(adv)
        peripheral = p
        connectionJob =
            scope.launch {
                try {
                    withTimeout(CONNECT_TIMEOUT_MS) { p.connect() }
                    val l = SensorLink(p, this)
                    link = l
                    l.awaitReady()
                    val status = l.readStatus()
                    hardwareId = status.hardwareId.toHexString()
                    val config = l.getConfig()
                    val best = (1..INITIAL_SYNCS).map { l.timeSync() }.minOf { it.t1Ns - it.t0Ns }
                    _state.update {
                        it.copy(
                            phase = SessionPhase.CONNECTED,
                            status = status,
                            config = config,
                            role =
                                if (status.role ==
                                    RoleCode.RIGHT_WRIST
                                ) {
                                    RoleCode.RIGHT_WRIST
                                } else {
                                    RoleCode.LEFT_WRIST
                                },
                            bestRttMs = best / NANOS_PER_MS,
                        )
                    }
                    launch { l.statusUpdates().collect(::onStatus) }
                    l.awaitDisconnect()
                    onDisconnected()
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    fail(e)
                    disconnect()
                }
            }
    }

    fun disconnect() {
        recordingJob?.cancel()
        writer?.discard()
        writer = null
        connectionJob?.cancel()
        connectionJob = null
        link = null
        val p = peripheral
        peripheral = null
        if (p != null) {
            scope.launch {
                runCatching { p.disconnect() }
                p.close()
            }
        }
        _state.update {
            it.copy(phase = SessionPhase.IDLE, status = null, inSet = false, recordingId = null, workoutId = null)
        }
    }

    fun setRole(role: Int) {
        val l = link ?: return
        scope.launch {
            try {
                l.setRole(role)
                _state.update { it.copy(role = role) }
            } catch (e: Exception) {
                fail(e)
            }
        }
    }

    fun identify() {
        val l = link ?: return
        scope.launch { runCatching { l.identify(IDENTIFY_MS) } }
    }

    fun setExercise(name: String) = _state.update { it.copy(exercise = name) }

    /** Starts recording, optionally linked to a workout; returns the recording id, or null if it did not start. */
    fun startRecording(workoutId: String? = null): String? {
        val l = link ?: return null
        if (recordingJob?.isActive == true || _state.value.phase == SessionPhase.SAVING) return null
        recordingId = UuidV7.generate()
        recordingWorkoutId = workoutId
        startedAt = Instant.now()
        startNs = SystemClock.elapsedRealtimeNanos()
        expectedIndex = 0
        lastSeq = -1
        accelWindow.clear()
        gyroWindow.clear()
        val w = RecordingWriter(File(context.cacheDir, "recording-$recordingId"))
        writer = w
        _state.update {
            it.copy(
                phase = SessionPhase.RECORDING,
                recordingId = recordingId,
                workoutId = workoutId,
                samples = 0,
                samplesLost = 0,
                packets = 0,
                elapsedS = 0,
                sets = 0,
                inSet = false,
            )
        }
        recordingJob =
            connectionJob?.let { parent ->
                scope.launch(parent) {
                    try {
                        val subscribed = CompletableDeferred<Unit>()
                        launch {
                            l.data { subscribed.complete(Unit) }.collect { (rxNs, bytes) -> onData(w, rxNs, bytes) }
                        }
                        subscribed.await()
                        repeat(BURST_SYNCS) { w.sync(hardwareId, l.timeSync()) }
                        l.startStream()
                        while (true) {
                            delay(SYNC_PERIOD_MS)
                            repeat(BURST_SYNCS) { w.sync(hardwareId, l.timeSync()) }
                            _state.update {
                                it.copy(
                                    elapsedS =
                                        (SystemClock.elapsedRealtimeNanos() - startNs) / NANOS_PER_S,
                                )
                            }
                        }
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        fail(e)
                    }
                }
            }
        return recordingId
    }

    /** Marks the start or the end of a set from the Sensors screen; the marks become labels for tuning. */
    fun toggleSet() {
        val s = _state.value
        markSet(
            start = !s.inSet,
            exercise = s.exercise,
            setId = null,
            setPosition = if (s.inSet) s.sets else s.sets + 1,
        )
    }

    /**
     * Writes a `set_start` / `set_end` user mark into the running recording (no-op without one).
     * [setPosition] is the label written as `set`; [setId] links the mark to a workout set.
     */
    fun markSet(
        start: Boolean,
        exercise: String?,
        setId: String?,
        setPosition: Int,
    ) {
        val w = writer ?: return
        val event =
            buildJsonObject {
                put("t_ns", SystemClock.elapsedRealtimeNanos())
                put("type", "user_mark")
                put("note", if (start) "set_start" else "set_end")
                if (!exercise.isNullOrBlank()) put("exercise", exercise.trim())
                put("set", setPosition)
                if (setId != null) put("set_id", setId)
            }
        w.event(event.toString())
        _state.update { it.copy(inSet = start, sets = if (start) it.sets + 1 else it.sets) }
    }

    /** Stops the recording and saves it in the background; the returned job completes when it is saved and linked. */
    fun stopRecording(): Job? {
        val l = link ?: return null
        val w = writer ?: return null
        val id = recordingId
        val workoutId = recordingWorkoutId
        val started = startedAt
        val hardware = hardwareId
        _state.update { it.copy(phase = SessionPhase.SAVING) }
        val job =
            scope.launch {
                runCatching { l.stopStream() }
                recordingJob?.cancel()
                recordingJob = null
                writer = null
                try {
                    recordingsDir.mkdirs()
                    val name = RecordingWriter.fileName(compactUtc(started), id)
                    val file = File(recordingsDir, name)
                    val meta = meta()
                    val sha256 =
                        withContext(Dispatchers.IO) {
                            w.finish(meta, file)
                            sha256Hex(file)
                        }
                    val deviceId = recordingDao.deviceIdByHardwareId(hardware)
                    val now = System.currentTimeMillis()
                    recordingDao.insert(
                        RecordingEntity(
                            id = id,
                            workoutId = workoutId,
                            uri = file.absolutePath,
                            sha256 = sha256,
                            startedAt = started.toEpochMilli(),
                            endedAt = now,
                            devices = JsonArray(listOfNotNull(deviceId).map(::JsonPrimitive)).toString(),
                            createdAt = now,
                        ),
                    )
                    // A recording with a workout goes up with the workout; a standalone one goes up on its own.
                    if (workoutId == null && sync.config != null) RecordingUploadWorker.enqueue(context, id, file)
                } catch (e: Exception) {
                    fail(e)
                }
                refreshRecordings()
                _state.update {
                    it.copy(
                        phase = if (link != null) SessionPhase.CONNECTED else SessionPhase.IDLE,
                        inSet = false,
                        recordingId = null,
                        workoutId = null,
                    )
                }
            }
        saveJob = job
        return job
    }

    /** Stops the recording, if any, and suspends until it is saved and linked to its workout. */
    suspend fun stopRecordingAndAwait() {
        (stopRecording() ?: saveJob)?.join()
    }

    fun deleteRecording(recording: SavedRecording) {
        recording.file.delete()
        scope.launch { recordingDao.deleteByUri(recording.file.absolutePath) }
        refreshRecordings()
    }

    private fun onAdvertisement(adv: Advertisement) {
        val id = adv.identifier.toString()
        val hwid = adv.serviceData(serviceUuid)
        val label =
            when {
                hwid != null && hwid.size >= HWID_SIZE -> {
                    "LiftTracker-W-" + hwid.copyOfRange(HWID_SIZE - 2, HWID_SIZE).toHexString().uppercase()
                }

                else -> {
                    adv.name ?: adv.peripheralName ?: id
                }
            }
        advertisements[id] = adv
        _state.update { s ->
            val others = s.found.filterNot { it.id == id }
            s.copy(found = (others + FoundSensor(id, label, adv.rssi)).sortedByDescending { it.rssi })
        }
    }

    private fun onData(
        w: RecordingWriter,
        rxNs: Long,
        bytes: ByteArray,
    ) {
        if (writer !== w) return
        w.packet(hardwareId, rxNs, bytes)
        val packet = runCatching { DataPacket.decode(bytes) }.getOrNull() ?: return
        val lost = (packet.firstSampleIndex - expectedIndex).coerceAtLeast(0)
        expectedIndex = packet.firstSampleIndex + packet.samples.size
        lastSeq = packet.packetSeq
        val range = _state.value.config ?: return
        val gPerCount = range.accelRangeG / SensorProtocol.COUNTS_FULL_SCALE
        val radPerCount = Math.toRadians(range.gyroRangeDps / SensorProtocol.COUNTS_FULL_SCALE)
        packet.samples.forEach { s ->
            accelWindow.addLast((magnitude(s.ax, s.ay, s.az) * gPerCount).toFloat())
            gyroWindow.addLast((magnitude(s.gx, s.gy, s.gz) * radPerCount).toFloat())
        }
        val keep = range.rateHz * CHART_SECONDS
        while (accelWindow.size > keep) accelWindow.removeFirst()
        while (gyroWindow.size > keep) gyroWindow.removeFirst()
        _state.update {
            it.copy(
                samples = it.samples + packet.samples.size,
                samplesLost = it.samplesLost + lost,
                packets = it.packets + 1,
                accelG = accelWindow.toList(),
                gyroRadS = gyroWindow.toList(),
            )
        }
    }

    private fun onStatus(status: SensorStatus) {
        _state.update { it.copy(status = status) }
        writer?.status(
            hardwareId,
            StatusLine(
                rxNs = SystemClock.elapsedRealtimeNanos(),
                state = stateName(status.state),
                batteryMv = status.batteryMv,
                flags = status.flags,
                fifoOverflows = status.fifoOverflows,
            ),
        )
    }

    private fun onDisconnected() {
        if (_state.value.phase == SessionPhase.RECORDING) stopRecording()
        link = null
        _state.update { it.copy(phase = SessionPhase.IDLE, status = null, error = "Disconnected") }
    }

    private fun meta(): RecordingMeta {
        val s = _state.value
        val status = s.status
        val config = s.config ?: StreamConfig(0, 0, 0, 0, 0)
        val watch = status?.deviceKind == DeviceKind.WATCH
        val role = if (s.role == RoleCode.RIGHT_WRIST) "right_wrist" else "left_wrist"
        return RecordingMeta(
            recordingId = recordingId,
            createdBy = CreatedBy("lifttracker-android", appVersion()),
            phoneClock = PhoneClock(startNs, DateTimeFormatter.ISO_INSTANT.format(startedAt)),
            sensorConfig = if (watch) "wrist" else "single_implement",
            sensors =
                listOf(
                    RecordedSensor(
                        hardwareId = hardwareId,
                        name = s.sensorName.orEmpty(),
                        role = if (watch) role else "implement",
                        firmwareVersion =
                            status
                                ?.firmwareVersion
                                ?.let { "${it.first}.${it.second}.${it.third}" }
                                .orEmpty(),
                        protocolVersion = SensorProtocol.PROTOCOL_VERSION,
                        config =
                            SensorConfigValues(
                                config.rateHz,
                                config.accelRangeG,
                                config.gyroRangeDps,
                                config.dlpfHz,
                                config.samplesPerPacket,
                            ),
                        mounting =
                            Mounting(
                                if (watch) "wrist" else "unknown",
                                if (s.role ==
                                    RoleCode.RIGHT_WRIST
                                ) {
                                    "right"
                                } else {
                                    "left"
                                },
                            ),
                    ),
                ),
            stats = RecordingStats(packetsReceived = s.packets, samplesLost = s.samplesLost),
        )
    }

    private fun refreshRecordings() {
        val files =
            recordingsDir
                .listFiles { f -> f.name.endsWith(".lt-rec.zip") }
                ?.sortedByDescending { it.name }
                .orEmpty()
        scope.launch {
            // The id is read from the zip on an IO thread; the file name only holds the end of it.
            val saved =
                withContext(Dispatchers.IO) {
                    files.map { SavedRecording(it, (it.length() + KB - 1) / KB, RecordingArchive.readRecordingId(it)) }
                }
            _state.update { s -> s.copy(recordings = saved) }
        }
    }

    private fun fail(e: Exception) {
        _state.update { it.copy(error = "${e.javaClass.simpleName}: ${e.message.orEmpty()}") }
    }

    private fun appVersion(): String =
        context.packageManager
            .getPackageInfo(context.packageName, 0)
            .versionName
            .orEmpty()

    private companion object {
        val serviceUuid = Uuid.parse(SensorProtocol.SERVICE)
        val compactFormat: DateTimeFormatter =
            DateTimeFormatter
                .ofPattern(
                    "yyyyMMdd'T'HHmmss'Z'",
                ).withZone(ZoneOffset.UTC)

        fun sha256Hex(file: File): String {
            val digest = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { input ->
                val buffer = ByteArray(BUFFER_SIZE)
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    digest.update(buffer, 0, n)
                }
            }
            return digest.digest().toHexString()
        }

        fun compactUtc(instant: Instant): String = compactFormat.format(instant)

        fun magnitude(
            x: Int,
            y: Int,
            z: Int,
        ) = sqrt(x.toDouble() * x + y.toDouble() * y + z.toDouble() * z)

        fun stateName(state: Int) =
            when (state) {
                SensorState.IDLE -> "idle"
                SensorState.STREAMING -> "streaming"
                SensorState.CALIBRATING -> "calibrating"
                else -> "error"
            }

        const val CONNECT_TIMEOUT_MS = 20_000L
        const val INITIAL_SYNCS = 20
        const val BURST_SYNCS = 5
        const val SYNC_PERIOD_MS = 5_000L
        const val IDENTIFY_MS = 1_000
        const val CHART_SECONDS = 5
        const val HWID_SIZE = 6
        const val NANOS_PER_MS = 1e6
        const val NANOS_PER_S = 1_000_000_000L
        const val KB = 1024L
        const val BUFFER_SIZE = 64 * 1024
    }
}
