// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// What the recording tells the user and the rest of the app.
@MainActor
public struct TreadmillOutputs {
    public let belt: BeltWarningSink
    /// A session was saved by one press; true when it fills a set of the web app.
    public let onSaved: @MainActor (_ forWorkout: Bool) -> Void
    /// An event of docs/automations.md happened.
    public let onEvent: @MainActor (_ event: String) -> Void
    /// `TreadmillRecording.recordedSet` now answers something else.
    public let onRecordedSet: @MainActor () -> Void

    public init(
        belt: BeltWarningSink? = nil,
        onSaved: @escaping @MainActor (Bool) -> Void = { _ in },
        onEvent: @escaping @MainActor (String) -> Void = { _ in },
        onRecordedSet: @escaping @MainActor () -> Void = {}
    ) {
        self.belt = belt ?? NoBeltWarning()
        self.onSaved = onSaved
        self.onEvent = onEvent
        self.onRecordedSet = onRecordedSet
    }
}

@MainActor
private final class Running {
    let id: String
    let startedElapsedMs: Int64
    let startedAtMs: Int64
    let name: String
    let machine: String?
    let kind: MachineKind
    let recorder: CardioRecorder
    var rangeUsed: HeartRange?
    var draftedMs: Int64

    init(
        id: String, startedElapsedMs: Int64, startedAtMs: Int64, name: String, machine: String?, kind: MachineKind,
        nowMs: Int64
    ) {
        self.id = id
        self.startedElapsedMs = startedElapsedMs
        self.startedAtMs = startedAtMs
        self.name = name
        self.machine = machine
        self.kind = kind
        recorder = CardioRecorder(kind)
        draftedMs = nowMs
    }
}

/// The connection to the machine and the session being recorded, kept alive across screens.
/// Everything that happens during a session happens here, so that it goes on with the screen off.
/// Make one for the whole app: making it takes up what a closed app left behind.
@MainActor
public final class TreadmillRecording {
    public static let reconnectLimitMs: Int64 = 120_000
    public static let retryMs: Int64 = 3_000
    public static let tickMs: Int64 = 1_000
    public static let crashDraftMs: Int64 = 30_000
    public static let settleMs: Int64 = 5_000

    public private(set) var state: TreadmillState
    /// Called inside the change: do not call back into the recording from it.
    public var onChange: (@MainActor (TreadmillState) -> Void)?
    /// A session saved by one press filled a set: the screen goes back to the page.
    public var onFilledSet: (@MainActor () -> Void)?
    /// The name given to sessions that start by themselves, by the kind of the machine.
    public var sessionName: @MainActor (MachineKind) -> String = { _ in "" }

    private let scheduler: Scheduler
    private let store: CardioStoring
    /// Starts whatever keeps the process alive during a session.
    private let onRecordingStarted: @MainActor () -> Void
    private let sources: HeartSources
    private let memory: TreadmillMemory
    private let handoff: TreadmillHandoff
    private let testLog: @MainActor () -> EventLogging?
    private let outputs: TreadmillOutputs
    private let zone: @MainActor () -> String

    private var link: TreadmillLink?
    private var ticker: Cancellable?
    private var retry: Cancellable?
    private var deadline: Cancellable?
    /// Numbers the connection attempts: callbacks of an earlier one are not heard.
    private var attempt = 0
    private var running: Running?
    /// The recorded set told last.
    private var toldSet: SetRef?
    private var feed = TreadmillFeed()
    private let watcher = BeltWatcher()
    private lazy var beltEvents = BeltEvents(outputs.onEvent)
    private lazy var incline = InclineRunner(scheduler: scheduler, testLog: testLog) { [weak self] in
        self?.publishControl()
    }
    private lazy var starter = BeltStarter(
        scheduler: scheduler,
        testLog: testLog,
        onChange: { [weak self] countdown, waiting in
            self?.change {
                $0.startCountdown = countdown
                $0.startingBelt = waiting
            }
        },
        onFailed: { [weak self] in self?.change { $0.notice = .startFailed } }
    )
    private lazy var stopper = BeltStopper(
        scheduler: scheduler,
        testLog: testLog,
        warning: outputs.belt,
        freshSpeed: { [weak self] in
            guard let self else { return nil }
            return self.feed.freshSpeed(self.scheduler.elapsedMs)
        },
        onChange: { [weak self] stopping in self?.change { $0.stoppingBelt = stopping } },
        onResult: { [weak self] still in self?.beltChecked(still) }
    )
    private lazy var ending = SessionEnding(
        scheduler: scheduler,
        onPending: { [weak self] pending in self?.change { $0.ending = pending } },
        onDue: { [weak self] pressedMs in self?.endAll(pressedMs) }
    )
    private var loggedState: (TreadmillPhase, TreadmillNotice?, InclineOff?)?

    /// The level accepted last on this connection, and when.
    private var accepted: (atMs: Int64, level: Double)?

    /// The kind of the machine of this link; a treadmill until it says otherwise.
    private var kind: MachineKind { link?.kind ?? .treadmill }
    private var onTreadmill: Bool { kind == .treadmill }

    /// Set when the screen was left during a session: the link is dropped when it ends.
    private var left = false

    public init(
        scheduler: Scheduler,
        store: CardioStoring,
        onRecordingStarted: @escaping @MainActor () -> Void = {},
        sources: HeartSources? = nil,
        memory: TreadmillMemory? = nil,
        handoff: TreadmillHandoff? = nil,
        testLog: @escaping @MainActor () -> EventLogging? = { nil },
        outputs: TreadmillOutputs? = nil,
        zone: @escaping @MainActor () -> String = { TimeZone.current.identifier }
    ) {
        let memory = memory ?? TreadmillMemory(MemoryKeyValues())
        let outputs = outputs ?? TreadmillOutputs()
        self.scheduler = scheduler
        self.store = store
        self.onRecordingStarted = onRecordingStarted
        self.sources = sources ?? HeartSources()
        self.memory = memory
        self.handoff = handoff ?? TreadmillHandoff(MemoryKeyValues())
        self.testLog = testLog
        self.outputs = outputs
        self.zone = zone
        store.recoverCrashDrafts()
        state = TreadmillState(finished: store.draft(), control: RangeState(range: memory.range))
    }

    /// The treadmill screen is shown.
    public func entered() { left = false }

    /// Ignored while recording.
    public func connect(_ link: TreadmillLink) {
        if running != nil || state.stoppingBelt { return }
        dropLink()
        self.link = link
        watcher.newConnection()
        change {
            $0.phase = .connecting
            $0.kind = nil
            $0.deviceName = link.name
            $0.live = LiveTreadmill()
            $0.notice = nil
        }
        ticker = scheduler.every(Self.tickMs) { [weak self] in self?.tick() }
        open(link)
    }

    /// Also the screen being left: while recording, or while the belt is being started or stopped,
    /// the link is dropped only when that ends.
    public func disconnect() {
        starter.cancelCountdown()
        if running != nil || state.stoppingBelt || state.startingBelt {
            left = true
            return
        }
        dropLink()
    }

    /// Needs a connected machine and no session waiting to be saved.
    public func start(_ name: String) {
        use(name)
        if state.phase != .connected || state.finished != nil || state.stoppingBelt { return }
        starter.abort()
        begin(sinceMs: nil)
    }

    /// The explicit press on the treadmill screen, and nothing else: starts the belt after a
    /// countdown. `name` is for the session that the moving belt then begins.
    public func startBelt(_ name: String) {
        use(name)
        if startControl() == nil { return }
        change { $0.notice = nil }
        starter.begin { [weak self] in self?.startControl() }
    }

    /// `name` is given to sessions of the connected kind from now on.
    private func use(_ name: String) {
        let named = kind
        let others = sessionName
        sessionName = { $0 == named ? name : others($0) }
    }

    /// The Cancel button, or the app going to the background.
    public func cancelStart() { starter.cancelCountdown() }

    /// Nil unless the belt may be started now: connected, seen still and nothing else going on.
    private func startControl() -> TreadmillControl? {
        let free = running == nil && state.finished == nil && !state.stoppingBelt
        let connected = state.phase == .connected && !state.reconnecting
        let still = feed.speed(scheduler.elapsedMs).map { $0 < BeltWatcher.movingMps } ?? false
        return onTreadmill && free && connected && still ? link?.control : nil
    }

    /// One press to end everything, at once: from the screen or from the notification.
    public func endNow() { endAll(scheduler.elapsedMs) }

    /// The set was ticked `agoMs` ago. Any set but the one of the running session is ignored.
    public func setDone(_ ref: SetRef, agoMs: Int64 = 0) {
        guard let session = running, handoff.boundTo(session.id) == ref else { return }
        ending.tick(ref, pressedMs: scheduler.elapsedMs - agoMs)
    }

    public func setUndone(_ ref: SetRef) { ending.untick(ref) }

    /// The set of the running session, or nil.
    public func recordedSet() -> SetRef? { running.flatMap { handoff.boundTo($0.id) } }

    private func tellRecordedSet() {
        let now = recordedSet()
        if now == toldSet { return }
        toldSet = now
        outputs.onRecordedSet()
    }

    /// Ends the session at `pressedMs`, saves it and stops the belt, unless it is seen still. The
    /// link is kept until the stop is checked.
    private func endAll(_ pressedMs: Int64) {
        guard let session = running else { return }
        let linked = link != nil && !state.reconnecting
        // Only a treadmill has a belt to stop.
        let moving = session.kind == .treadmill && stopper.check()
        // Already true now, so that close() and whatever watches the state keep the link.
        close(max(pressedMs - session.startedElapsedMs, 0))
        if !linked { dropLink() }
        if state.finished?.id == session.id {
            let forWorkout = save()
            if forWorkout { onFilledSet?() }
            // Not saved: the draft stays, with its notice.
            if state.finished == nil { outputs.onSaved(forWorkout) }
        }
        // Only now, so that the page finds the result: one call for the whole press.
        tellRecordedSet()
        if moving { stopper.send(link?.control) }
    }

    private func beltChecked(_ still: Bool) {
        stopNotice(still)
        // The screen was left while the belt was being checked.
        if left && running == nil { dropLink() }
    }

    private func stopNotice(_ stopped: Bool) {
        change {
            if !stopped {
                $0.notice = .stopFailed
            } else if $0.notice == .stopFailed {
                $0.notice = nil
            }
        }
    }

    /// Ends the session now, or at the last reading when the link is down.
    public func stop() {
        guard let session = running else { return }
        let lost = state.reconnecting
        finish(lost ? session.recorder.lastReadingMs ?? 0 : scheduler.elapsedMs - session.startedElapsedMs)
        if lost { dropLink() }
    }

    /// True when the saved session belongs to a set of the web app.
    @discardableResult
    public func save() -> Bool {
        guard let finished = state.finished else { return false }
        do {
            try store.save(finished.id)
        } catch {
            change { $0.notice = .notSaved }
            return false
        }
        watcher.sessionClosed()
        change {
            $0.finished = store.draft()
            $0.notice = nil
        }
        return handoff.saved(finished)
    }

    public func discard() {
        guard let id = state.finished?.id else { return }
        store.discard(id)
        store.removeCrashDraft(id)
        handoff.discarded(id)
        watcher.sessionClosed()
        change {
            $0.finished = store.draft()
            $0.notice = nil
        }
    }

    /// The web app opened the screen for a set of the workout.
    public func openForSet(_ ref: SetRef) {
        handoff.open(ref, runningId: running?.id)
        ending.keepOnly(recordedSet())
        tellRecordedSet()
    }

    /// Holding the range is offered only during a session, and has to be turned on for each.
    public func setHolding(_ on: Bool) {
        if !on {
            incline.turnOff()
        } else {
            guard let session = running, onTreadmill, let machine = link?.control?.inclinationRange, !state.reconnecting
            else { return }
            incline.turnOn(machine, memory.range, atMs: scheduler.elapsedMs - session.startedElapsedMs)
            session.rangeUsed = memory.range
        }
        publishControl()
    }

    public func setRange(_ range: HeartRange) {
        memory.range = range
        incline.change(range)
        if incline.isOn { running?.rangeUsed = range }
        publishControl()
    }

    /// One press of a resistance button: one command at a time.
    public func changeResistance(up: Bool) {
        guard let link, let control = link.control, let range = state.resistance.range, !state.resistance.busy
        else { return }
        let sentMs = scheduler.elapsedMs
        // Right after a command the machine may still report the level before it.
        let settling = accepted.map { sentMs - $0.atMs < Self.settleMs } ?? false
        let level = nextLevel(
            range, reported: settling ? nil : state.live.resistanceLevel, lastAccepted: accepted?.level, up: up)
        let id = link.id
        let sentOn = attempt
        change {
            $0.resistance.busy = true
            $0.resistance.failure = nil
        }
        control.setResistance(level) { [weak self] result in
            guard let self else { return }
            self.testLog()?.event("treadmill_command", [
                ("command", .string("resistance")),
                ("value", .double(level)),
                ("result", .bool(result == .accepted)),
                ("answer_ms", .int(self.scheduler.elapsedMs - sentMs)),
            ])
            if result == .notSupported, let id { self.memory.rememberResistanceRefused(id) }
            // Another connection meanwhile: the answer is not about it.
            if sentOn != self.attempt { return }
            if result == .accepted { self.accepted = (self.scheduler.elapsedMs, level) }
            self.change {
                $0.resistance = ResistanceState(
                    range: result == .notSupported ? nil : range, failure: result == .accepted ? nil : result)
            }
        }
    }

    /// The only command besides the incline. It also turns the range control off.
    public func stopBelt() {
        guard onTreadmill, let control = link?.control else { return }
        starter.abort()
        incline.turnOff()
        publishControl()
        let sentMs = scheduler.elapsedMs
        let sentOn = attempt
        control.stopBelt { [weak self] stopped in
            guard let self else { return }
            self.testLog()?.event("treadmill_command", [
                ("command", .string("stop")),
                ("value", .null),
                ("result", .bool(stopped)),
                ("answer_ms", .int(self.scheduler.elapsedMs - sentMs)),
            ])
            // A failure is always said; a success of an earlier connection takes nothing back.
            if !stopped || sentOn == self.attempt { self.stopNotice(stopped) }
        }
    }

    /// Calls `onRecordingStarted` again when the app is back in the foreground.
    public func ensureService() {
        if running != nil || state.stoppingBelt { onRecordingStarted() }
    }

    private func begin(sinceMs: Int64?) {
        let now = scheduler.elapsedMs
        let startedElapsed = sinceMs ?? now
        let session = Running(
            id: UuidV7.generate(nowMs: scheduler.nowMs),
            startedElapsedMs: startedElapsed,
            startedAtMs: scheduler.nowMs - (now - startedElapsed),
            name: sessionName(kind),
            machine: state.deviceName,
            kind: kind,
            nowMs: now
        )
        running = session
        // The seconds it took to see that the belt moves belong to the session.
        if let sinceMs {
            for entry in feed.since(sinceMs) { record(session, entry.atMs, entry.data) }
        }
        watcher.sessionStarted(sinceMs == nil ? nil : now)
        handoff.started(session.id)
        incline.reset()
        change {
            $0.phase = .recording
            $0.startedElapsedMs = session.startedElapsedMs
            $0.startedAtMs = session.startedAtMs
            $0.live.distanceM = session.recorder.distanceM
            $0.notice = nil
        }
        publishControl()
        onRecordingStarted()
        tellRecordedSet()
    }

    /// The heart rate of the machine is not recorded from here: `tick` records the best source.
    private func record(_ session: Running, _ atMs: Int64, _ data: MachineData) {
        var reading = MachineReading.of(atMs - session.startedElapsedMs, data)
        reading.heartRateBpm = nil
        session.recorder.add(reading)
    }

    private func open(_ link: TreadmillLink) {
        attempt += 1
        let current = attempt
        link.open(
            onConnected: { [weak self] in
                guard let self, current == self.attempt else { return }
                self.onConnected()
            },
            onData: { [weak self] data in
                guard let self, current == self.attempt else { return }
                self.onData(data)
            },
            onClosed: { [weak self] _ in
                guard let self, current == self.attempt else { return }
                // This attempt is over: nothing more of it is heard.
                self.attempt += 1
                self.onClosed()
            }
        )
    }

    private func onClosed() {
        if running != nil {
            onLinkLost()
            retry?.cancel()
            retry = scheduler.after(Self.retryMs) { [weak self] in
                guard let self, let link = self.link else { return }
                self.open(link)
            }
            return
        }
        let notice: TreadmillNotice = state.phase == .connecting ? .connectionFailed : .disconnected
        dropLink()
        change { $0.notice = notice }
        stopper.linkGone()
    }

    private func onConnected() {
        deadline?.cancel()
        deadline = nil
        guard let link else { return }
        if let id = link.id { memory.connected(kind, RememberedTreadmill(id: id, name: link.name)) }
        let incline = onTreadmill ? link.control?.inclinationRange : nil
        let refused = link.id.map(memory.refusesResistance) ?? false
        let resistance = onTreadmill || refused ? nil : link.control?.resistanceRange
        accepted = nil
        change {
            $0.phase = running != nil ? .recording : .connected
            $0.kind = kind
            $0.reconnecting = false
            $0.notice = nil
            $0.canStopBelt = onTreadmill && link.control != nil
            $0.control.machine = incline
            $0.resistance = ResistanceState(range: resistance)
        }
        guard let log = testLog() else { return }
        if onTreadmill {
            log.event("treadmill_machine", [
                ("control", .bool(link.control != nil)),
                ("min_percent", .of(incline?.minPercent)),
                ("max_percent", .of(incline?.maxPercent)),
                ("increment_percent", .of(incline?.incrementPercent)),
            ])
        }
        log.event("machine", [
            ("kind", .string(kind.rawValue)),
            ("protocol", .string(link.protocolName)),
            ("min_level", .of(resistance?.min)),
            ("max_level", .of(resistance?.max)),
            ("increment_level", .of(resistance?.increment)),
        ])
    }

    private func onData(_ data: MachineData) {
        let now = scheduler.elapsedMs
        feed.add(now, data)
        if onTreadmill, let speed = data.speedMps {
            // First: the stopper may drop the link when the screen was left.
            beltEvents.seen(speed, recording: running != nil)
            starter.seen(speed)
            stopper.seen(speed)
        }
        var distance = data.totalDistanceM.map(Double.init)
        if let session = running {
            record(session, now, data)
            distance = session.recorder.distanceM
        }
        change {
            // A machine may split its values over several notifications.
            $0.live.speedMps = data.speedMps ?? $0.live.speedMps
            $0.live.inclinePercent = data.inclinationPercent ?? $0.live.inclinePercent
            $0.live.distanceM = distance ?? $0.live.distanceM
            $0.live.cadencePerMin = data.cadencePerMin ?? $0.live.cadencePerMin
            $0.live.powerW = data.powerOutputW ?? $0.live.powerW
            $0.live.resistanceLevel = data.resistanceLevel ?? $0.live.resistanceLevel
        }
    }

    /// Once a second while there is a link or a session.
    private func tick() {
        let now = scheduler.elapsedMs
        let connected = state.phase == .connected || state.phase == .recording && !state.reconnecting
        let heart = heartRate(now, connected: connected)
        let session = running
        if let session, let heart {
            session.recorder.addHeartRate(now - session.startedElapsedMs, heart.bpm, heart.source)
        }
        change {
            $0.live.heartRateBpm = heart?.bpm
            $0.live.heartSource = heart?.source
            $0.live.heartSeen = $0.live.heartSeen || heart != nil
        }
        if let log = testLog() { logTreadmill(log) }
        if let session, now - session.draftedMs >= Self.crashDraftMs { writeCrashDraft(session, now) }
        if !connected { return }
        // On other machines: whether the person moves, in the place of the speed of a belt.
        let speed = onTreadmill ? feed.speed(now) : feed.motion(now)
        let event = watcher.update(
            atMs: now, speedMps: speed, recording: session != nil, blocked: state.finished != nil
        )
        switch event {
        case let .start(sinceMs): begin(sinceMs: sinceMs)
        case let .end(lastMovedMs): endAt(lastMovedMs)
        case nil: hold(now, bpm: heart?.bpm, speed: speed)
        }
        dropIfLeftIdle(speed)
    }

    /// The screen was left after the start was sent, and no session came of it.
    private func dropIfLeftIdle(_ speed: Double?) {
        let busy = running != nil || state.startingBelt || state.stoppingBelt
        let still = speed.map { $0 < BeltWatcher.movingMps } ?? false
        if left && !busy && still { dropLink() }
    }

    private func change(_ transform: (inout TreadmillState) -> Void) {
        var next = state
        transform(&next)
        let changed = next != state
        state = next
        if changed { onChange?(next) }
        guard let log = testLog() else { return }
        let now = (state.phase, state.notice, state.control.offReason)
        if let logged = loggedState, logged == now { return }
        loggedState = now
        log.event("treadmill_state", [
            ("phase", .string(now.0.rawValue)),
            ("notice", .of(now.1?.rawValue)),
            ("off_reason", .of(now.2?.rawValue)),
        ])
    }

    private func logTreadmill(_ log: EventLogging) {
        let now = state
        if now.phase != .connected && now.phase != .recording { return }
        log.event("treadmill", [
            ("phase", .string(now.phase.rawValue)),
            ("reconnecting", .bool(now.reconnecting)),
            ("speed_mps", .of(now.live.speedMps)),
            ("incline_percent", .of(now.live.inclinePercent)),
            ("distance_m", .of(now.live.distanceM)),
            ("bpm", .of(now.live.heartRateBpm)),
            ("bpm_source", .of(now.live.heartSource?.rawValue)),
            ("control", .bool(now.control.on)),
            ("status", .string(now.control.status.rawValue)),
        ])
    }

    private func heartRate(_ now: Int64, connected: Bool) -> HeartRate? {
        let watch = sources.watch.bpm()
        sources.strap.setWanted(connected && watch == nil, treadmillId: link?.id)
        return chooseHeartRate(watch: watch, strap: sources.strap.bpm(), machine: feed.heartRate(now))
    }

    private func hold(_ now: Int64, bpm: Int?, speed: Double?) {
        guard onTreadmill, let session = running, let control = link?.control else { return }
        let input = InclineInput(
            atMs: now - session.startedElapsedMs, bpm: bpm, speedMps: speed, inclinePercent: feed.incline(now)
        )
        incline.tick(input, control)
        publishControl()
    }

    private func endAt(_ lastMovedMs: Int64) {
        guard let session = running else { return }
        finish(lastMovedMs - session.startedElapsedMs)
    }

    private func publishControl() {
        change {
            $0.control.range = memory.range
            $0.control.on = incline.isOn
            $0.control.status = incline.status
            $0.control.offReason = incline.offReason
        }
    }

    private func onLinkLost() {
        starter.abort()
        incline.turnOff(.linkLost)
        sources.strap.setWanted(false, treadmillId: nil)
        feed.clear()
        publishControl()
        change {
            $0.reconnecting = true
            $0.live = LiveTreadmill()
            $0.canStopBelt = false
            $0.control.machine = nil
            $0.resistance = ResistanceState()
        }
        if deadline != nil { return }
        deadline = scheduler.after(Self.reconnectLimitMs) { [weak self] in
            guard let self else { return }
            self.deadline = nil
            self.finish(self.running?.recorder.lastReadingMs ?? 0)
            self.dropLink()
            self.change { $0.notice = .linkLost }
        }
    }

    /// Ends the connection, whatever its state.
    private func dropLink() {
        attempt += 1
        ticker?.cancel()
        ticker = nil
        retry?.cancel()
        retry = nil
        let old = link
        link = nil
        old?.close()
        starter.abort()
        left = false
        feed.clear()
        beltEvents.reset()
        sources.strap.setWanted(false, treadmillId: nil)
        change {
            $0.phase = .idle
            $0.reconnecting = false
            $0.live = LiveTreadmill()
            $0.canStopBelt = false
            $0.control.machine = nil
            $0.resistance = ResistanceState()
        }
    }

    /// Writes the session up to `endMs` as a draft, so that it survives even if the app is closed
    /// before Save.
    private func finish(_ endMs: Int64) {
        close(endMs)
        tellRecordedSet()
    }

    /// `finish` without telling about the recorded set.
    private func close(_ endMs: Int64) {
        guard let session = running else { return }
        running = nil
        ending.cancel()
        deadline?.cancel()
        deadline = nil
        incline.turnOff(.sessionEnded)
        watcher.sessionClosed()
        let cut = session.recorder.upTo(endMs)
        var notice: TreadmillNotice?
        if cut.lastReadingMs == nil {
            notice = .nothingRecorded
            handoff.nothingRecorded(session.id)
            store.removeCrashDraft(session.id)
        } else {
            do {
                try store.writeDraft(session.id, document(session, cut, endMs))
                store.removeCrashDraft(session.id)
            } catch {
                // The crash draft stays and is offered at the next start.
                notice = .notSaved
            }
        }
        change {
            $0.phase = .connected
            $0.startedElapsedMs = nil
            $0.startedAtMs = nil
            $0.finished = store.draft()
            $0.notice = notice
        }
        publishControl()
        // A belt already still is told now: the link may be dropped before the next reading.
        if session.kind == .treadmill, let speed = feed.freshSpeed(scheduler.elapsedMs), speed < BeltWatcher.movingMps {
            beltEvents.seen(speed, recording: false)
        }
        // The screen was left while recording.
        if left && !state.stoppingBelt { dropLink() }
    }

    /// The session so far, up to its last reading, for the case that the app does not live to the end.
    private func writeCrashDraft(_ session: Running, _ now: Int64) {
        session.draftedMs = now
        guard let endMs = session.recorder.lastReadingMs else { return }
        try? store.writeCrashDraft(session.id, document(session, session.recorder.upTo(endMs), endMs))
    }

    private func document(_ session: Running, _ recorder: CardioRecorder, _ endMs: Int64) -> String {
        CardioJson.encode(CardioSession(
            id: session.id,
            name: session.name,
            startedAtMs: session.startedAtMs,
            endedAtMs: session.startedAtMs + endMs,
            timeZone: zone(),
            machine: session.machine,
            summary: recorder.summary(endMs / 1000),
            samples: recorder.samples(),
            updatedAtMs: scheduler.nowMs,
            hrSource: recorder.heartSource,
            hrTarget: session.rangeUsed,
            kind: session.kind
        ))
    }
}
