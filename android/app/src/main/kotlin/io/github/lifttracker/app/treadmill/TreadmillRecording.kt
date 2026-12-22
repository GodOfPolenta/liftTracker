// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.CardioHeader
import io.github.lifttracker.core.cardio.CardioJson
import io.github.lifttracker.core.cardio.CardioRecorder
import io.github.lifttracker.core.cardio.CardioSession
import io.github.lifttracker.core.cardio.TreadmillReading
import io.github.lifttracker.core.ftms.TreadmillData
import io.github.lifttracker.core.id.UuidV7
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.IOException
import java.time.Instant
import java.time.ZoneId

enum class TreadmillPhase { IDLE, CONNECTING, CONNECTED, RECORDING }

enum class TreadmillNotice { CONNECTION_FAILED, DISCONNECTED, LINK_LOST, NOTHING_RECORDED, NOT_SAVED }

/** Latest values of the treadmill. */
data class LiveTreadmill(
    val speedMps: Double? = null,
    val inclinePercent: Double? = null,
    val distanceM: Double? = null,
    val heartRateBpm: Int? = null,
)

data class TreadmillState(
    val phase: TreadmillPhase = TreadmillPhase.IDLE,
    val deviceName: String? = null,
    /** True while recording without a link, waiting for it to come back. */
    val reconnecting: Boolean = false,
    val live: LiveTreadmill = LiveTreadmill(),
    /** Monotonic and wall-clock start of the running session, in milliseconds. */
    val startedElapsedMs: Long? = null,
    val startedAtMs: Long? = null,
    /** A finished session waiting for Save or Discard. */
    val finished: CardioHeader? = null,
    val notice: TreadmillNotice? = null,
)

/** Times of the recording: [elapsedMs] is monotonic and keeps running while the phone sleeps. */
class TreadmillClock(
    val elapsedMs: () -> Long,
    val now: () -> Instant = Instant::now,
    val zone: () -> ZoneId = ZoneId::systemDefault,
)

private class Running(
    val startedElapsedMs: Long,
    val startedAt: Instant,
    val name: String,
    val machine: String?,
) {
    val recorder = CardioRecorder()
}

/**
 * The connection to the treadmill and the session being recorded, kept alive across screens.
 * All calls must come from the dispatcher of [scope].
 */
@Suppress("TooManyFunctions")
class TreadmillRecording(
    private val scope: CoroutineScope,
    private val store: CardioStore,
    private val clock: TreadmillClock,
    /** Starts whatever keeps the process alive during a session. */
    private val onRecordingStarted: () -> Unit,
) {
    private val flow = MutableStateFlow(TreadmillState(finished = store.draft()))
    val state: StateFlow<TreadmillState> = flow.asStateFlow()

    private var linkJob: Job? = null
    private var deadline: Job? = null
    private var running: Running? = null

    /** Ignored while recording. */
    fun connect(link: TreadmillLink) {
        if (running != null) return
        linkJob?.cancel()
        flow.update {
            it.copy(
                phase = TreadmillPhase.CONNECTING,
                deviceName = link.name,
                live = LiveTreadmill(),
                notice = null,
            )
        }
        linkJob = scope.launch { follow(link) }
    }

    /** Ignored while recording. */
    fun disconnect() {
        if (running != null) return
        dropLink()
    }

    /** Needs a connected treadmill and no session waiting to be saved. */
    fun start(name: String) {
        val current = flow.value
        if (current.phase != TreadmillPhase.CONNECTED || current.finished != null) return
        val session = Running(clock.elapsedMs(), clock.now(), name, current.deviceName)
        running = session
        flow.update {
            it.copy(
                phase = TreadmillPhase.RECORDING,
                startedElapsedMs = session.startedElapsedMs,
                startedAtMs = session.startedAt.toEpochMilli(),
                live = it.live.copy(distanceM = null),
                notice = null,
            )
        }
        onRecordingStarted()
    }

    /** Ends the session now, or at the last reading when the link is down. */
    fun stop() {
        if (running == null) return
        val lost = flow.value.reconnecting
        finish(atLastReading = lost)
        if (lost) dropLink()
    }

    fun save() {
        val id = flow.value.finished?.id ?: return
        try {
            store.save(id)
        } catch (_: IOException) {
            flow.update { it.copy(notice = TreadmillNotice.NOT_SAVED) }
            return
        }
        flow.update { it.copy(finished = store.draft(), notice = null) }
    }

    fun discard() {
        val id = flow.value.finished?.id ?: return
        store.discard(id)
        flow.update { it.copy(finished = store.draft(), notice = null) }
    }

    @Suppress("TooGenericExceptionCaught", "SwallowedException")
    private suspend fun follow(link: TreadmillLink) {
        while (true) {
            try {
                link.run(::onConnected, ::onData)
            } catch (e: CancellationException) {
                // A connection timeout is a cancellation too; only stop when this job was cancelled.
                currentCoroutineContext().ensureActive()
            } catch (e: Exception) {
                // The BLE stack throws many types; all of them mean there is no link.
            }
            if (running == null) break
            onLinkLost()
            delay(RETRY_MS)
        }
        val notice =
            if (flow.value.phase == TreadmillPhase.CONNECTING) {
                TreadmillNotice.CONNECTION_FAILED
            } else {
                TreadmillNotice.DISCONNECTED
            }
        flow.update { it.copy(phase = TreadmillPhase.IDLE, live = LiveTreadmill(), notice = notice) }
    }

    private fun onConnected() {
        deadline?.cancel()
        deadline = null
        val phase = if (running != null) TreadmillPhase.RECORDING else TreadmillPhase.CONNECTED
        flow.update { it.copy(phase = phase, reconnecting = false, notice = null) }
    }

    private fun onData(data: TreadmillData) {
        val session = running
        var distance: Double? = data.totalDistanceM?.toDouble()
        if (session != null) {
            val reading = TreadmillReading.of(clock.elapsedMs() - session.startedElapsedMs, data)
            session.recorder.add(reading)
            distance = session.recorder.distanceM
        }
        flow.update {
            // A machine may split its values over several notifications.
            val live = it.live
            it.copy(
                live =
                    LiveTreadmill(
                        speedMps = data.speedMps ?: live.speedMps,
                        inclinePercent = data.inclinationPercent ?: live.inclinePercent,
                        distanceM = distance ?: live.distanceM,
                        heartRateBpm = data.heartRateBpm ?: live.heartRateBpm,
                    ),
            )
        }
    }

    private fun onLinkLost() {
        flow.update { it.copy(reconnecting = true, live = LiveTreadmill()) }
        if (deadline != null) return
        deadline =
            scope.launch {
                delay(RECONNECT_LIMIT_MS)
                deadline = null
                finish(atLastReading = true)
                dropLink()
                flow.update { it.copy(notice = TreadmillNotice.LINK_LOST) }
            }
    }

    private fun dropLink() {
        linkJob?.cancel()
        linkJob = null
        flow.update { it.copy(phase = TreadmillPhase.IDLE, reconnecting = false, live = LiveTreadmill()) }
    }

    /** Writes the session as a draft, so that it survives even if the app is closed before Save. */
    private fun finish(atLastReading: Boolean) {
        val session = running ?: return
        running = null
        deadline?.cancel()
        deadline = null
        val lastMs = session.recorder.lastReadingMs
        var notice: TreadmillNotice? = null
        if (lastMs == null) {
            notice = TreadmillNotice.NOTHING_RECORDED
        } else {
            val endMs = if (atLastReading) lastMs else clock.elapsedMs() - session.startedElapsedMs
            try {
                write(session, endMs)
            } catch (_: IOException) {
                notice = TreadmillNotice.NOT_SAVED
            }
        }
        flow.update {
            it.copy(
                phase = TreadmillPhase.CONNECTED,
                startedElapsedMs = null,
                startedAtMs = null,
                finished = store.draft(),
                notice = notice,
            )
        }
    }

    private fun write(
        session: Running,
        endMs: Long,
    ) {
        val id = UuidV7.generate().toString()
        val document =
            CardioSession(
                id = id,
                name = session.name,
                startedAt = session.startedAt,
                endedAt = session.startedAt.plusMillis(endMs),
                timeZone = clock.zone().id,
                machine = session.machine,
                summary = session.recorder.summary(endMs / MS_PER_S),
                samples = session.recorder.samples(),
                updatedAt = clock.now(),
            )
        store.writeDraft(id, CardioJson.encode(document))
    }

    companion object {
        const val RECONNECT_LIMIT_MS = 120_000L
        const val RETRY_MS = 3_000L
        private const val MS_PER_S = 1000L
    }
}
