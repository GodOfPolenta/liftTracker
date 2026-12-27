// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.BeltEvent
import io.github.lifttracker.core.cardio.BeltWatcher
import io.github.lifttracker.core.cardio.CardioHeader
import io.github.lifttracker.core.cardio.CardioJson
import io.github.lifttracker.core.cardio.CardioRecorder
import io.github.lifttracker.core.cardio.CardioSession
import io.github.lifttracker.core.cardio.HeartRange
import io.github.lifttracker.core.cardio.InclineInput
import io.github.lifttracker.core.cardio.InclineOff
import io.github.lifttracker.core.cardio.InclineStatus
import io.github.lifttracker.core.cardio.MachineReading
import io.github.lifttracker.core.ftms.InclinationRange
import io.github.lifttracker.core.ftms.MachineData
import io.github.lifttracker.core.ftms.MachineKind
import io.github.lifttracker.core.ftms.ResistanceRange
import io.github.lifttracker.core.ftms.nextLevel
import io.github.lifttracker.core.heartrate.HeartRate
import io.github.lifttracker.core.heartrate.HeartSource
import io.github.lifttracker.core.heartrate.chooseHeartRate
import io.github.lifttracker.core.id.UuidV7
import io.github.lifttracker.core.testlog.TestLog
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.put
import java.io.IOException
import java.time.Instant
import java.time.ZoneId
import java.util.Locale

enum class TreadmillPhase { IDLE, CONNECTING, CONNECTED, RECORDING }

enum class TreadmillNotice {
    CONNECTION_FAILED,
    DISCONNECTED,
    LINK_LOST,
    NOTHING_RECORDED,
    NOT_SAVED,
    STOP_FAILED,
    START_FAILED,
}

/** Latest values of the machine, and the heart rate of the best source. */
data class LiveTreadmill(
    val speedMps: Double? = null,
    val inclinePercent: Double? = null,
    val distanceM: Double? = null,
    val heartRateBpm: Int? = null,
    val heartSource: HeartSource? = null,
    val cadencePerMin: Double? = null,
    val powerW: Int? = null,
    val resistanceLevel: Double? = null,
    /** A heart rate was there at some time on this connection. */
    val heartSeen: Boolean = false,
)

/** The resistance of a machine other than a treadmill. */
data class ResistanceState(
    /** What the connected machine accepts; null hides the buttons. */
    val range: ResistanceRange? = null,
    /** A command waits for its answer. */
    val busy: Boolean = false,
    /** How the last command failed; null when it did not. */
    val failure: CommandResult? = null,
)

/** The heart rate range and what the incline control does with it. */
data class RangeState(
    val range: HeartRange = HeartRange(),
    /** What the connected machine accepts; null hides the control. */
    val machine: InclinationRange? = null,
    val on: Boolean = false,
    val status: InclineStatus = InclineStatus.OFF,
    val offReason: InclineOff? = null,
)

data class TreadmillState(
    val phase: TreadmillPhase = TreadmillPhase.IDLE,
    /** The kind of the machine connected last; null while it is not known. */
    val kind: MachineKind? = null,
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
    val control: RangeState = RangeState(),
    val resistance: ResistanceState = ResistanceState(),
    /** The connected machine can be told to stop the belt. */
    val canStopBelt: Boolean = false,
    /** Seconds left before the belt is started; null without a countdown. */
    val startCountdown: Int? = null,
    /** The start was sent and the belt is not moving yet. */
    val startingBelt: Boolean = false,
    /** The set was ticked and everything ends in a few seconds. */
    val ending: Boolean = false,
    /** The belt was told to stop and has not been seen still yet. */
    val stoppingBelt: Boolean = false,
)

/** What the recording tells the user and the rest of the app. */
class TreadmillOutputs(
    val belt: BeltWarningSink = NoBeltWarning,
    /** A session was saved by one press; true when it fills a set of the web app. */
    val onSaved: (forWorkout: Boolean) -> Unit = {},
    /** An event of docs/automations.md happened. */
    val onEvent: (String) -> Unit = {},
    /** [TreadmillRecording.recordedSet] now answers something else. */
    val onRecordedSet: () -> Unit = {},
)

/** Times of the recording: [elapsedMs] is monotonic and keeps running while the phone sleeps. */
class TreadmillClock(
    val elapsedMs: () -> Long,
    val now: () -> Instant = Instant::now,
    val zone: () -> ZoneId = ZoneId::systemDefault,
)

/** Where heart rate comes from besides the treadmill. */
class HeartSources(
    val watch: LiveHeartSource = LiveHeartSource { null },
    val strap: StrapMonitor = NoStrap,
)

private class Running(
    val id: String,
    val startedElapsedMs: Long,
    val startedAt: Instant,
    val name: String,
    val machine: String?,
    val kind: MachineKind,
) {
    val recorder = CardioRecorder(kind)
    var rangeUsed: HeartRange? = null
}

/**
 * The connection to the machine and the session being recorded, kept alive across screens.
 * Everything that happens during a session happens here, so that it goes on with the screen off.
 * All calls must come from the dispatcher of [scope].
 */
@Suppress("TooManyFunctions")
class TreadmillRecording(
    private val scope: CoroutineScope,
    private val store: CardioStore,
    private val clock: TreadmillClock,
    /** Starts whatever keeps the process alive during a session. */
    private val onRecordingStarted: () -> Unit,
    private val sources: HeartSources = HeartSources(),
    private val memory: TreadmillMemory = TreadmillMemory(MemoryKeyValues()),
    private val handoff: TreadmillHandoff = TreadmillHandoff(MemoryKeyValues()),
    private val testLog: () -> TestLog? = { null },
    private val outputs: TreadmillOutputs = TreadmillOutputs(),
) {
    private val flow =
        MutableStateFlow(TreadmillState(finished = store.draft(), control = RangeState(range = memory.range)))
    val state: StateFlow<TreadmillState> = flow.asStateFlow()

    private var linkJob: Job? = null
    private var deadline: Job? = null
    private var running: Running? = null

    /** The recorded set told last. */
    private var toldSet: SetRef? = null
    private var link: TreadmillLink? = null
    private val feed = TreadmillFeed()
    private val watcher = BeltWatcher()
    private val beltEvents = BeltEvents(outputs.onEvent)
    private val incline = InclineRunner(scope, ::publishControl, testLog)
    private val starter =
        BeltStarter(
            scope = scope,
            elapsedMs = clock.elapsedMs,
            testLog = testLog,
            onChange = { countdown, waiting ->
                change { it.copy(startCountdown = countdown, startingBelt = waiting) }
            },
            onFailed = { change { it.copy(notice = TreadmillNotice.START_FAILED) } },
        )
    private val stopper =
        BeltStopper(
            scope = scope,
            elapsedMs = clock.elapsedMs,
            testLog = testLog,
            warning = outputs.belt,
            freshSpeed = { feed.freshSpeed(clock.elapsedMs()) },
            onChange = { stopping -> change { it.copy(stoppingBelt = stopping) } },
            onResult = ::beltChecked,
        )
    private val ending =
        SessionEnding(scope, { pending -> change { it.copy(ending = pending) } }, ::endAll)
    private val filled = MutableSharedFlow<Unit>(extraBufferCapacity = 1)

    /** A session saved by one press filled a set: the screen goes back to the page. */
    val filledSet: SharedFlow<Unit> = filled.asSharedFlow()
    private var loggedState: Triple<TreadmillPhase, TreadmillNotice?, InclineOff?>? = null

    /** Set when the screen was left during a session: the link is dropped when it ends. */
    private var left = false

    /** The name given to sessions that start by themselves, by the kind of the machine. */
    var sessionName: (MachineKind) -> String = { "" }

    /** The kind of the machine of this link; a treadmill until it says otherwise. */
    private val kind get() = link?.kind ?: MachineKind.TREADMILL
    private val onTreadmill get() = kind == MachineKind.TREADMILL

    /** The level accepted last on this connection, and when. */
    private var accepted: Pair<Long, Double>? = null

    /** The treadmill screen is shown. */
    fun entered() {
        left = false
    }

    /** Ignored while recording. */
    fun connect(link: TreadmillLink) {
        if (running != null || flow.value.stoppingBelt) return
        dropLink()
        this.link = link
        watcher.newConnection()
        change {
            it.copy(
                phase = TreadmillPhase.CONNECTING,
                kind = null,
                deviceName = link.name,
                live = LiveTreadmill(),
                notice = null,
            )
        }
        linkJob = scope.launch { follow(link) }
    }

    /**
     * Also the screen being left: while recording, or while the belt is being started or stopped, the
     * link is dropped only when that ends.
     */
    fun disconnect() {
        starter.cancelCountdown()
        if (running != null || flow.value.stoppingBelt || flow.value.startingBelt) {
            left = true
            return
        }
        dropLink()
    }

    /** Needs a connected machine and no session waiting to be saved. */
    fun start(name: String) {
        useName(name)
        val current = flow.value
        if (current.phase != TreadmillPhase.CONNECTED || current.finished != null || current.stoppingBelt) return
        starter.abort()
        begin(sinceMs = null)
    }

    /**
     * The explicit press on the treadmill screen, and nothing else: starts the belt after a
     * countdown. [name] is for the session that the moving belt then begins.
     */
    fun startBelt(name: String) {
        useName(name)
        if (startControl() == null) return
        change { it.copy(notice = null) }
        starter.begin(::startControl)
    }

    /** [name] is given to sessions of the connected kind from now on. */
    private fun useName(name: String) {
        val named = kind
        val others = sessionName
        sessionName = { if (it == named) name else others(it) }
    }

    /** The Cancel button, or the app going to the background. */
    fun cancelStart() = starter.cancelCountdown()

    /** Null unless the belt may be started now: connected, seen still and nothing else going on. */
    private fun startControl(): TreadmillControl? {
        val now = flow.value
        val free = running == null && now.finished == null && !now.stoppingBelt
        val connected = now.phase == TreadmillPhase.CONNECTED && !now.reconnecting
        val speed = feed.speed(clock.elapsedMs())
        val still = speed != null && speed < BeltWatcher.MOVING_MPS
        return link?.control?.takeIf { onTreadmill && free && connected && still }
    }

    /** One press to end everything, at once: from the screen or from the notification. */
    fun endNow() = endAll(clock.elapsedMs())

    /** The set was ticked [agoMs] ago. Any set but the one of the running session is ignored. */
    fun setDone(
        ref: SetRef,
        agoMs: Long = 0,
    ) {
        val session = running ?: return
        if (handoff.boundTo(session.id) != ref) return
        ending.tick(ref, clock.elapsedMs() - agoMs)
    }

    fun setUndone(ref: SetRef) = ending.untick(ref)

    /** The set of the running session, or null. */
    fun recordedSet(): SetRef? = running?.let { handoff.boundTo(it.id) }

    private fun tellRecordedSet() {
        val now = recordedSet()
        if (now == toldSet) return
        toldSet = now
        outputs.onRecordedSet()
    }

    /**
     * Ends the session at [pressedMs], saves it and stops the belt, unless it is seen still. The
     * link is kept until the stop is checked.
     */
    private fun endAll(pressedMs: Long) {
        val session = running ?: return
        val linked = link != null && !flow.value.reconnecting
        // Only a treadmill has a belt to stop.
        val moving = session.kind == MachineKind.TREADMILL && stopper.check()
        // Already true now, so that close() and whatever watches the state keep the link.
        close((pressedMs - session.startedElapsedMs).coerceAtLeast(0))
        if (!linked) dropLink()
        if (flow.value.finished?.id == session.id) {
            val forWorkout = save()
            if (forWorkout) filled.tryEmit(Unit)
            // Not saved: the draft stays, with its notice.
            if (flow.value.finished == null) outputs.onSaved(forWorkout)
        }
        // Only now, so that the page finds the result: one call for the whole press.
        tellRecordedSet()
        if (moving) stopper.send(link?.control)
    }

    private fun beltChecked(still: Boolean) {
        change {
            val kept = it.notice.takeIf { notice -> notice != TreadmillNotice.STOP_FAILED }
            it.copy(notice = if (still) kept else TreadmillNotice.STOP_FAILED)
        }
        // The screen was left while the belt was being checked.
        if (left && running == null) dropLink()
    }

    /** Ends the session now, or at the last reading when the link is down. */
    fun stop() {
        val session = running ?: return
        val last = session.recorder.lastReadingMs
        val lost = flow.value.reconnecting
        finish(if (lost) last ?: 0 else clock.elapsedMs() - session.startedElapsedMs)
        if (lost) dropLink()
    }

    /** True when the saved session belongs to a set of the web app. */
    fun save(): Boolean {
        val finished = flow.value.finished ?: return false
        try {
            store.save(finished.id)
        } catch (_: IOException) {
            change { it.copy(notice = TreadmillNotice.NOT_SAVED) }
            return false
        }
        watcher.sessionClosed()
        change { it.copy(finished = store.draft(), notice = null) }
        return handoff.saved(finished)
    }

    fun discard() {
        val id = flow.value.finished?.id ?: return
        store.discard(id)
        handoff.discarded(id)
        watcher.sessionClosed()
        change { it.copy(finished = store.draft(), notice = null) }
    }

    /** The web app opened the screen for a set of the workout. */
    fun openForSet(ref: SetRef) {
        handoff.open(ref, running?.id)
        ending.keepOnly(recordedSet())
        tellRecordedSet()
    }

    /** Holding the range is offered only during a session, and has to be turned on for each. */
    fun setHolding(on: Boolean) {
        if (!on) {
            incline.turnOff()
        } else {
            val session = running ?: return
            val machine = link?.control?.inclinationRange?.takeIf { onTreadmill } ?: return
            if (flow.value.reconnecting) return
            incline.turnOn(machine, memory.range, clock.elapsedMs() - session.startedElapsedMs)
            session.rangeUsed = memory.range
        }
        publishControl()
    }

    fun setRange(range: HeartRange) {
        memory.range = range
        incline.change(range)
        if (incline.isOn) running?.rangeUsed = range
        publishControl()
    }

    /** One press of a resistance button: one command at a time. */
    fun changeResistance(up: Boolean) {
        val control = link?.control ?: return
        val state = flow.value
        val range = state.resistance.range ?: return
        if (state.resistance.busy) return
        // Right after a command the machine may still report the level before it.
        val settling = accepted?.let { (atMs, _) -> clock.elapsedMs() - atMs < SETTLE_MS } == true
        val level = nextLevel(range, state.live.resistanceLevel.takeUnless { settling }, accepted?.second, up)
        val id = link?.id
        change { it.copy(resistance = it.resistance.copy(busy = true, failure = null)) }
        scope.launch {
            val sentMs = clock.elapsedMs()
            val result = control.setResistance(level)
            testLog()?.event("treadmill_command") {
                put("command", "resistance")
                put("value", level)
                put("result", result == CommandResult.ACCEPTED)
                put("answer_ms", clock.elapsedMs() - sentMs)
            }
            if (result == CommandResult.NOT_SUPPORTED) id?.let(memory::rememberResistanceRefused)
            // Another connection meanwhile: the answer is not about it.
            if (link?.control !== control) return@launch
            if (result == CommandResult.ACCEPTED) accepted = clock.elapsedMs() to level
            change {
                it.copy(
                    resistance =
                        ResistanceState(
                            range = range.takeIf { result != CommandResult.NOT_SUPPORTED },
                            failure = result.takeIf { failed -> failed != CommandResult.ACCEPTED },
                        ),
                )
            }
        }
    }

    /** The only command besides the incline. It also turns the range control off. */
    fun stopBelt() {
        val control = link?.control?.takeIf { onTreadmill } ?: return
        starter.abort()
        incline.turnOff()
        publishControl()
        scope.launch {
            val sentMs = clock.elapsedMs()
            val stopped = control.stopBelt()
            testLog()?.event("treadmill_command") {
                put("command", "stop")
                put("value", null as Double?)
                put("result", stopped)
                put("answer_ms", clock.elapsedMs() - sentMs)
            }
            change {
                val kept = it.notice.takeIf { notice -> notice != TreadmillNotice.STOP_FAILED }
                it.copy(notice = if (stopped) kept else TreadmillNotice.STOP_FAILED)
            }
        }
    }

    /** Tries again what Android refused from the background. */
    fun ensureService() {
        if (running != null || flow.value.stoppingBelt) onRecordingStarted()
    }

    private fun begin(sinceMs: Long?) {
        val now = clock.elapsedMs()
        val startedElapsed = sinceMs ?: now
        val session =
            Running(
                id = UuidV7.generate().toString(),
                startedElapsedMs = startedElapsed,
                startedAt = clock.now().minusMillis(now - startedElapsed),
                name = sessionName(kind),
                machine = flow.value.deviceName,
                kind = kind,
            )
        running = session
        // The seconds it took to see that the belt moves belong to the session.
        if (sinceMs != null) feed.since(sinceMs).forEach { (atMs, data) -> record(session, atMs, data) }
        watcher.sessionStarted(sinceMs?.let { now })
        handoff.started(session.id)
        incline.reset()
        change {
            it.copy(
                phase = TreadmillPhase.RECORDING,
                startedElapsedMs = session.startedElapsedMs,
                startedAtMs = session.startedAt.toEpochMilli(),
                live = it.live.copy(distanceM = session.recorder.distanceM),
                notice = null,
            )
        }
        publishControl()
        onRecordingStarted()
        tellRecordedSet()
    }

    /** The heart rate of the machine is not recorded from here: [tick] records the best source. */
    private fun record(
        session: Running,
        atMs: Long,
        data: MachineData,
    ) {
        val reading = MachineReading.of(atMs - session.startedElapsedMs, data)
        session.recorder.add(reading.copy(heartRateBpm = null))
    }

    @Suppress("TooGenericExceptionCaught", "SwallowedException")
    private suspend fun follow(link: TreadmillLink) {
        coroutineScope {
            val ticker =
                launch {
                    while (true) {
                        delay(TICK_MS)
                        tick()
                    }
                }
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
            ticker.cancel()
        }
        val notice =
            if (flow.value.phase == TreadmillPhase.CONNECTING) {
                TreadmillNotice.CONNECTION_FAILED
            } else {
                TreadmillNotice.DISCONNECTED
            }
        forgetLink()
        change { it.copy(notice = notice) }
        stopper.linkGone()
    }

    private fun onConnected() {
        deadline?.cancel()
        deadline = null
        val phase = if (running != null) TreadmillPhase.RECORDING else TreadmillPhase.CONNECTED
        link?.let { connected -> connected.id?.let { memory.connected(kind, RememberedTreadmill(it, connected.name)) } }
        val incline = link?.control?.inclinationRange?.takeIf { onTreadmill }
        val refused = link?.id?.let(memory::refusesResistance) == true
        val resistance = link?.control?.resistanceRange?.takeIf { !onTreadmill && !refused }
        accepted = null
        change {
            it.copy(
                phase = phase,
                kind = kind,
                reconnecting = false,
                notice = null,
                canStopBelt = onTreadmill && link?.control != null,
                control = it.control.copy(machine = incline),
                resistance = ResistanceState(range = resistance),
            )
        }
        logMachine(incline, resistance)
    }

    private fun logMachine(
        incline: InclinationRange?,
        resistance: ResistanceRange?,
    ) {
        val log = testLog() ?: return
        if (onTreadmill) {
            log.event("treadmill_machine") {
                put("control", link?.control != null)
                put("min_percent", incline?.minPercent)
                put("max_percent", incline?.maxPercent)
                put("increment_percent", incline?.incrementPercent)
            }
        }
        log.event("machine") {
            put("kind", kind.wire)
            put("protocol", link?.protocol)
            put("min_level", resistance?.min)
            put("max_level", resistance?.max)
            put("increment_level", resistance?.increment)
        }
    }

    private fun onData(data: MachineData) {
        val now = clock.elapsedMs()
        feed.add(now, data)
        data.speedMps?.takeIf { onTreadmill }?.let {
            // First: the stopper may drop the link when the screen was left.
            beltEvents.seen(it, recording = running != null)
            starter.seen(it)
            stopper.seen(it)
        }
        val session = running
        var distance: Double? = data.totalDistanceM?.toDouble()
        if (session != null) {
            record(session, now, data)
            distance = session.recorder.distanceM
        }
        change {
            // A machine may split its values over several notifications.
            val live = it.live
            it.copy(
                live =
                    live.copy(
                        speedMps = data.speedMps ?: live.speedMps,
                        inclinePercent = data.inclinationPercent ?: live.inclinePercent,
                        distanceM = distance ?: live.distanceM,
                        cadencePerMin = data.cadencePerMin ?: live.cadencePerMin,
                        powerW = data.powerOutputW ?: live.powerW,
                        resistanceLevel = data.resistanceLevel ?: live.resistanceLevel,
                    ),
            )
        }
    }

    /** Once a second while there is a link or a session. */
    private fun tick() {
        val now = clock.elapsedMs()
        val phase = flow.value.phase
        val connected =
            phase == TreadmillPhase.CONNECTED || phase == TreadmillPhase.RECORDING && !flow.value.reconnecting
        val heart = heartRate(now, connected)
        val session = running
        if (session != null && heart != null) {
            session.recorder.addHeartRate(now - session.startedElapsedMs, heart.bpm, heart.source)
        }
        change {
            val seen = it.live.heartSeen || heart != null
            it.copy(live = it.live.copy(heartRateBpm = heart?.bpm, heartSource = heart?.source, heartSeen = seen))
        }
        testLog()?.let(::logTreadmill)
        if (!connected) return
        // On other machines: whether the person moves, in the place of the speed of a belt.
        val speed = if (onTreadmill) feed.speed(now) else feed.motion(now)
        when (val event = watcher.update(now, speed, session != null, flow.value.finished != null)) {
            is BeltEvent.Start -> begin(event.sinceMs)
            is BeltEvent.End -> endAt(event.lastMovedMs)
            null -> hold(now, heart?.bpm, speed)
        }
        dropIfLeftIdle(speed)
    }

    /** The screen was left after the start was sent, and no session came of it. */
    private fun dropIfLeftIdle(speed: Double?) {
        val now = flow.value
        val busy = running != null || now.startingBelt || now.stoppingBelt
        val still = speed != null && speed < BeltWatcher.MOVING_MPS
        if (left && !busy && still) dropLink()
    }

    private fun change(transform: (TreadmillState) -> TreadmillState) {
        flow.update(transform)
        val log = testLog() ?: return
        val now = flow.value
        val next = Triple(now.phase, now.notice, now.control.offReason)
        if (next == loggedState) return
        loggedState = next
        log.event("treadmill_state") {
            put("phase", now.phase.logName())
            put("notice", now.notice?.logName())
            put("off_reason", now.control.offReason?.logName())
        }
    }

    private fun logTreadmill(log: TestLog) {
        val now = flow.value
        if (now.phase != TreadmillPhase.CONNECTED && now.phase != TreadmillPhase.RECORDING) return
        log.event("treadmill") {
            put("phase", now.phase.logName())
            put("reconnecting", now.reconnecting)
            put("speed_mps", now.live.speedMps)
            put("incline_percent", now.live.inclinePercent)
            put("distance_m", now.live.distanceM)
            put("bpm", now.live.heartRateBpm)
            put("bpm_source", now.live.heartSource?.logName())
            put("control", now.control.on)
            put("status", now.control.status.logName())
        }
    }

    private fun Enum<*>.logName() = name.lowercase(Locale.ROOT)

    private fun heartRate(
        now: Long,
        connected: Boolean,
    ): HeartRate? {
        val watch = sources.watch.bpm()
        sources.strap.setWanted(connected && watch == null, link?.id)
        return chooseHeartRate(watch, sources.strap.bpm(), feed.heartRate(now))
    }

    private fun hold(
        now: Long,
        bpm: Int?,
        speed: Double?,
    ) {
        val session = running ?: return
        val control = link?.control?.takeIf { onTreadmill } ?: return
        incline.tick(InclineInput(now - session.startedElapsedMs, bpm, speed, feed.incline(now)), control)
        publishControl()
    }

    private fun endAt(lastMovedMs: Long) {
        val session = running ?: return
        finish(lastMovedMs - session.startedElapsedMs)
    }

    private fun publishControl() {
        change {
            it.copy(
                control =
                    it.control.copy(
                        range = memory.range,
                        on = incline.isOn,
                        status = incline.status,
                        offReason = incline.offReason,
                    ),
            )
        }
    }

    private fun onLinkLost() {
        starter.abort()
        incline.turnOff(InclineOff.LINK_LOST)
        sources.strap.setWanted(false, null)
        feed.clear()
        publishControl()
        change {
            it.copy(
                reconnecting = true,
                live = LiveTreadmill(),
                canStopBelt = false,
                control = it.control.copy(machine = null),
                resistance = ResistanceState(),
            )
        }
        if (deadline != null) return
        deadline =
            scope.launch {
                delay(RECONNECT_LIMIT_MS)
                deadline = null
                finish(running?.recorder?.lastReadingMs ?: 0)
                dropLink()
                change { it.copy(notice = TreadmillNotice.LINK_LOST) }
            }
    }

    private fun dropLink() {
        linkJob?.cancel()
        linkJob = null
        forgetLink()
    }

    private fun forgetLink() {
        starter.abort()
        link = null
        left = false
        feed.clear()
        beltEvents.reset()
        sources.strap.setWanted(false, null)
        change {
            it.copy(
                phase = TreadmillPhase.IDLE,
                reconnecting = false,
                live = LiveTreadmill(),
                canStopBelt = false,
                control = it.control.copy(machine = null),
                resistance = ResistanceState(),
            )
        }
    }

    /**
     * Writes the session up to [endMs] as a draft, so that it survives even if the app is closed
     * before Save.
     */
    private fun finish(endMs: Long) {
        close(endMs)
        tellRecordedSet()
    }

    /** [finish] without telling about the recorded set. */
    private fun close(endMs: Long) {
        val session = running ?: return
        running = null
        ending.cancel()
        deadline?.cancel()
        deadline = null
        incline.turnOff(InclineOff.SESSION_ENDED)
        watcher.sessionClosed()
        val cut = session.recorder.upTo(endMs)
        var notice: TreadmillNotice? = null
        if (cut.lastReadingMs == null) {
            notice = TreadmillNotice.NOTHING_RECORDED
            handoff.nothingRecorded(session.id)
        } else {
            try {
                write(session, cut, endMs)
            } catch (_: IOException) {
                notice = TreadmillNotice.NOT_SAVED
            }
        }
        change {
            it.copy(
                phase = TreadmillPhase.CONNECTED,
                startedElapsedMs = null,
                startedAtMs = null,
                finished = store.draft(),
                notice = notice,
            )
        }
        publishControl()
        // A belt already still is told now: the link may be dropped before the next reading.
        feed
            .freshSpeed(clock.elapsedMs())
            ?.takeIf { session.kind == MachineKind.TREADMILL }
            ?.takeIf { it < BeltWatcher.MOVING_MPS }
            ?.let { beltEvents.seen(it, recording = false) }
        // The screen was left while recording.
        if (left && !flow.value.stoppingBelt) dropLink()
    }

    private fun write(
        session: Running,
        recorder: CardioRecorder,
        endMs: Long,
    ) {
        val document =
            CardioSession(
                id = session.id,
                name = session.name,
                startedAt = session.startedAt,
                endedAt = session.startedAt.plusMillis(endMs),
                timeZone = clock.zone().id,
                machine = session.machine,
                summary = recorder.summary(endMs / MS_PER_S),
                samples = recorder.samples(),
                updatedAt = clock.now(),
                hrSource = recorder.heartSource,
                hrTarget = session.rangeUsed,
                kind = session.kind,
            )
        store.writeDraft(session.id, CardioJson.encode(document))
    }

    companion object {
        const val RECONNECT_LIMIT_MS = 120_000L
        const val RETRY_MS = 3_000L
        const val TICK_MS = 1_000L
        const val SETTLE_MS = 5_000L
        private const val MS_PER_S = 1000L
    }
}
