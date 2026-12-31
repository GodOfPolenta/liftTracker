// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The workout on the wrist (`docs/watch-protocol.md`, `docs/ios.md`): holds the last snapshot and the queue of
/// events, talks to the phone, runs the workout session, keeps the heart rate, measures the pushes, and signals the end of a rest and
/// the times of a timed set.
@MainActor
public final class WatchWorkoutController {
    private static let resendGapMs: Int64 = 2_000
    private static let heartPeriodMs: Int64 = 60_000
    private static let tickSlackMs: Int64 = 100
    private static let lifetimePeriodMs: Int64 = 30_000
    private static let lateLimitMs: Int64 = 5_000
    private static let sameSignalMs: Int64 = 1_000
    private static let maxTimedMs: Int64 = 30 * 60 * 1_000
    /// A walk can be far longer than a hold: as long as the heart rate is measured at most.
    private static let maxCardioMs: Int64 = maxMeasureMs
    /// A workout left open is not measured for ever.
    private static let maxMeasureMs: Int64 = 4 * 60 * 60 * 1_000
    private static let motionCheckMs: Int64 = 2_000
    /// Of the 100 expected in that time; the meter needs 25 a second.
    private static let minSamples = 50
    private static let savedSessionMs: Int64 = 5 * 60 * 1_000
    /// The web app refuses a whole message holding more.
    private static let maxBpm = 300.0
    /// How long the phone is waited for before saying that a finished workout is on the watch only.
    private static let ackWaitMs: Int64 = 2_000

    private enum SessionPhase: Equatable {
        case starting
        case running
        /// Refused or lost: tried again when the app is opened.
        case failed
        /// Ran for too long.
        case expired
    }

    private struct Session {
        let workoutId: String
        var phase: SessionPhase
        /// Wall clock of `begin`, then of the start of the session.
        var sinceMs: Int64
        var limit: Cancellable?
    }

    private let scheduler: Scheduler
    private let store: WatchStoring
    private let sender: WatchSending
    private let buzzer: WatchBuzzing
    private let sessions: WatchSessioning
    private let alerting: WatchAlerting
    private let motion: WatchMotionSensing
    private let log: EventLogging?

    public private(set) var state = WorkoutState()
    public var onChange: (() -> Void)?
    /// Set by the app while the workout screen is in front.
    public var screenOpen = false

    private var snapshot: WatchSnapshot?
    private var version: Int64 = .min
    private var queue: EventQueue
    /// The workout started here, until the phone has its `begin`.
    private var own: SnapshotWorkout?
    private var heart: HeartBuffer
    private var sampler: HeartSampler
    private var latest: LiveReading?
    private let watch: String

    /// Given up after 3 hours without phone and taps: nothing shown, measured or timed.
    private var abandoned = false
    private var lastUsed: Int64
    private var lastSentAt: Int64?
    private var lastHeartSentAt: Int64?
    private var session: Session?
    /// The set whose pushes are to be measured.
    private var measured: String?
    private var motionOn = false
    private var motionCheck: Cancellable?

    private var resend: Cancellable?
    private var resendHeart: Cancellable?
    private var heartTick: Cancellable?
    private var lifetime: Cancellable?
    private var restTimer: Cancellable?
    private var restScheduled: Int64?
    private var restSignalled: Int64?
    private var timer: (startedMs: Int64, goalS: Int?, cardio: Bool)?
    private var timerDue: Cancellable?
    private var timerSignalled: Int64?
    private var alerts: [WatchAlert: Int64] = [:]
    private var redraws: [Cancellable] = []
    private var cancelledAt: Int64?
    private var hintOver: Cancellable?

    public init(scheduler: Scheduler, store: WatchStoring, sender: WatchSending, buzzer: WatchBuzzing,
                session: WatchSessioning, alerting: WatchAlerting, motion: WatchMotionSensing,
                log: EventLogging? = nil) {
        self.scheduler = scheduler
        self.store = store
        self.sender = sender
        self.buzzer = buzzer
        sessions = session
        self.alerting = alerting
        self.motion = motion
        self.log = log
        watch = store.watchId
        queue = store.loadQueue()
        heart = store.loadHeart()
        sampler = HeartSampler(lastTime: heart.lastTime)
        if let stored = store.loadSnapshot() {
            snapshot = WatchSnapshot.parse(stored.json)
            version = stored.version
        }
        own = store.loadOwn().flatMap(WatchSnapshot.parse)?.workout
        state.routines = store.loadRoutines().flatMap(WatchRoutines.parse)
        state.begun = Set(store.begunRoutines.keys)
        lastUsed = scheduler.elapsedMs
        dropOwn()
        let stored = shown() != nil
        abandoned = WatchLifetime.startsAbandoned(
            hasWorkout: stored, usedAtMs: store.usedAtMs, nowMs: scheduler.nowMs)
        if !abandoned, stored {
            // Counted from the last use, not from this start.
            lastUsed -= max(scheduler.nowMs - store.usedAtMs, 0)
        }
        // Left by an earlier run; planned again below when still wanted.
        WatchAlert.allCases.forEach { alerting.cancel($0) }
        state.connected = sender.isReachable
        refresh()
    }

    // MARK: What the screen needs

    public func screenState() -> WorkoutScreenState {
        workoutScreenState(state, nowMs: scheduler.nowMs, nowElapsedMs: scheduler.elapsedMs)
    }

    /// How long until the rest countdown changes, or nil.
    public var nextRestChange: Int64? {
        nextRestChangeMs(restEndMs: state.view?.restEndMs, nowMs: scheduler.nowMs)
    }

    /// How long until the running time changes, or nil.
    public var nextTimerChange: Int64? {
        nextTimerChangeMs(startedMs: WatchWorkout.running(state.view)?.startedMs, nowMs: scheduler.nowMs)
    }

    // MARK: Phone

    /// A snapshot of the phone; one not above the last is ignored.
    public func receive(snapshot json: String, version number: Int64) {
        guard number > version else { return }
        log?.event("snapshot", [("json", .string(json))])
        guard let parsed = WatchSnapshot.parse(json) else { return }
        store.saveSnapshot(StoredSnapshot(json: json, version: number))
        version = number
        snapshot = parsed
        let left = queue.acknowledge(parsed.acks[watch])
        if left != queue {
            queue = left
            store.saveQueue(left)
        }
        dropOwn()
        if let ended = state.ended { state.ended = ended.acknowledged(queue) }
        let heartLeft = acknowledgeHeart(parsed.heartAcks[watch])
        let before = state.view?.workout.id
        if parsed.workout != nil && abandoned { revive() }
        refresh()
        open()
        // Still unacknowledged: send again, but not in a tight loop with the phone.
        resend?.cancel()
        resend = scheduler.after(gapLeft(lastSentAt)) { [weak self] in
            self?.resend = nil
            self?.sendQueue()
        }
        if before != nil && before != state.view?.workout.id {
            // The workout is over: its last samples go at once.
            resendHeart?.cancel()
            sendHeart()
        } else if heartLeft {
            resendHeart?.cancel()
            resendHeart = scheduler.after(gapLeft(lastHeartSentAt)) { [weak self] in
                self?.resendHeart = nil
                self?.sendHeart()
            }
        }
    }

    /// The routines of the phone; the same list again changes nothing, and one that comes late takes the place of no newer one.
    public func receive(routines json: String) {
        guard let list = WatchRoutines.parse(json), list.madeMs > state.routines?.madeMs ?? .min else { return }
        log?.event("routines", [("count", .of(list.routines.count)), ("made_ms", .int(list.madeMs))])
        store.saveRoutines(json)
        store.begunRoutines = begunSince(store.begunRoutines, madeMs: list.madeMs)
        state.routines = list
        state.begun = Set(store.begunRoutines.keys)
        onChange?()
        // Answered even without events: it says which list the watch holds.
        sendQueue(answer: true)
    }

    /// Sends what waits now, without the gap: the app is about to be suspended.
    public func flushNow() {
        resend?.cancel()
        resend = nil
        sendQueue()
        if resendHeart != nil {
            resendHeart?.cancel()
            resendHeart = nil
            sendHeart()
        }
    }

    public func reachabilityChanged() {
        let reachable = sender.isReachable
        log?.event("link", [("state", .string(reachable ? "reachable" : "unreachable"))])
        state.connected = reachable
        if reachable {
            used()
            abandoned = false
        }
        refresh()
        if reachable {
            sendQueue()
            sendHeart()
        }
    }

    /// The app was opened or came to the front.
    public func becameActive() {
        used()
        state.connected = sender.isReachable
        abandoned = false
        if session?.phase == .failed { session = nil }
        refresh()
    }

    /// The app left the front: what was said of a workout finished here is not said again.
    public func leftFront() {
        guard state.ended != nil else { return }
        state.ended = nil
        onChange?()
    }

    // MARK: Start and finish

    /// Starts a workout from the prepared one `from`, with or without the phone.
    public func begin(from: String) {
        // Also a second tap: a workout is already shown.
        guard state.view == nil, let routine = state.routines?.find(from) else { return }
        let now = scheduler.nowMs
        guard let copy = OwnWorkout.copy(routine, watch: watch, atMs: now) else { return }
        log?.event("begin", [("workout", .string(copy.workout.id)), ("from", .string(from))])
        // The copy before its `begin`: a kill in between leaves a copy nobody shows, never a `begin` without one.
        store.saveOwn(copy.snapshot)
        own = copy.workout
        store.begunRoutines[from] = now
        store.shownWorkout = copy.workout.id
        abandoned = false
        used()
        state.begun = Set(store.begunRoutines.keys)
        state.begunAtElapsedMs = scheduler.elapsedMs
        state.ended = nil
        clearSet()
        redraw(after: [tapGuardMs])
        commit(queue.begin(workout: copy.workout.id, from: from, sets: copy.setIds, atMs: now))
        buzzer.buzz(.confirm)
    }

    /// Finishes the workout, or throws it away without a set done.
    public func end(workout: String) {
        guard let view = state.view, view.workout.id == workout, view.canFinish else { return }
        let deleted = view.doneSets == 0
        log?.event("end", [("workout", .string(workout)), ("done_sets", .of(view.doneSets))])
        used()
        if deleted && (view.own || view.workout.begunOn == watch), let last = store.begunRoutines.max(by: { $0.value < $1.value }) {
            // Its routine takes its place again.
            store.begunRoutines[last.key] = nil
            state.begun = Set(store.begunRoutines.keys)
        }
        // Before the workout goes: the screen must know why it went.
        let wait = sender.isReachable ? Self.ackWaitMs : 0
        state.ended = EndedHere(workoutId: workout, seq: queue.nextSeq, deleted: deleted,
                                waitUntilElapsedMs: scheduler.elapsedMs + wait)
        clearSet()
        redraw(after: [wait])
        commit(queue.end(workout: workout, atMs: scheduler.nowMs))
        buzzer.buzz(.confirm)
        // Its last samples, after the events.
        resendHeart?.cancel()
        sendHeart()
    }

    /// The question on finishing was opened: the hint has done its work.
    public func finishAsked() {
        if !store.finishLearned { store.finishLearned = true }
        if !state.hintOfList { state.hintAtElapsedMs = nil }
        onChange?()
    }

    /// The list of the workout was opened: its hint has done its work.
    public func listOpened() {
        if !store.listLearned { store.listLearned = true }
        if state.hintOfList { state.hintAtElapsedMs = nil }
        onChange?()
    }

    /// Shows for a moment how to finish, or else how to see the exercises: one hint per workout, until the person has done it.
    public func showHint() {
        guard let view = state.view, view.current != nil, state.hintWorkout != view.workout.id else { return }
        let finish = view.canFinish && !store.finishLearned
        guard finish || !store.listLearned else { return }
        state.hintOfList = !finish
        state.hintWorkout = view.workout.id
        state.hintAtElapsedMs = scheduler.elapsedMs
        hintOver?.cancel()
        hintOver = scheduler.after(hintMs) { [weak self] in self?.onChange?() }
        onChange?()
    }

    private func clearSet() {
        state.confirmation = nil
        state.turned = nil
        state.turnedLoad = nil
    }

    /// Once its `begin` is acknowledged the copy is of no more use.
    private func dropOwn() {
        guard let own, !WatchShown.ownPending(own, snapshot: snapshot, queue: queue, watch: watch) else { return }
        self.own = nil
        store.saveOwn(nil)
    }

    private func shown() -> WatchView? {
        WatchShown.view(snapshot: snapshot, own: own, queue: queue, watch: watch)
    }

    // MARK: Taps

    /// Ticks the set to do, or stops its running time. Ignored while the button is the undo one, without reps
    /// where the exercise has them, and when `setId` is given and is no longer the set to do.
    public func confirm(load: Double?, reps: Int?, setId: String? = nil) {
        guard let (view, target) = tapped(setId) else { return }
        let exercise = view.workout.exercises[target.ex]
        // A timed or cardio set is only ticked by stopping its time.
        if exercise.timed && target.startedMs == nil { return }
        if exercise.cardio && !WatchCardio.running(target) { return }
        if !exercise.timed && !exercise.cardio && !exercise.noReps && reps == nil { return }
        if undoNow() != .none || lockedTimer(target) { return }
        used()
        let now = scheduler.nowMs
        // A recorded cardio set has its time from the machine.
        let startedMs = exercise.cardio && target.recording ? nil : target.startedMs
        let durationS = startedMs.flatMap { WatchWorkout.heldSeconds(startedMs: $0, nowMs: now) }
        // Stopped before a full second: no set.
        if startedMs != nil && durationS == nil {
            undoSet(view.workout.id, target)
            return
        }
        // Read before the commit, which moves on to the next set.
        let pushes = measuredPushes(target.id, reps: reps)
        logTap("confirm", view.workout.id, target.id, load, reps, durationS)
        // Before the next set is shown, so that the button is already locked on it.
        state.confirmation = SetConfirmation(workoutId: view.workout.id, setId: target.id,
                                          atElapsedMs: scheduler.elapsedMs)
        state.turned = nil
        state.turnedLoad = nil
        redraw(after: [tapGuardMs, undoWindowMs])
        commit(queue.done(workout: view.workout.id, set: target.id, load: load, reps: reps, atMs: now,
                          pushes: pushes, durationS: durationS))
        buzzer.buzz(.confirm)
    }

    /// Unticks the set confirmed last, while the button offers it.
    public func undo() {
        guard let view = state.view, let confirmation = state.confirmation, undoNow() == .ready,
              let target = view.workout.sets.first(where: { $0.id == confirmation.setId }) else { return }
        used()
        undoSet(view.workout.id, target)
    }

    /// Starts the time of a timed or cardio set; only the first needs time to get into position.
    public func start(setId: String? = nil) {
        guard let (view, target) = tapped(setId), undoNow() == .none else { return }
        let exercise = view.workout.exercises[target.ex]
        guard exercise.timed || exercise.cardio, target.startedMs == nil,
              !(exercise.cardio && target.recording) else { return }
        // The second tap of a double tap on Cancel.
        if let cancelledAt, scheduler.elapsedMs - cancelledAt < tapGuardMs { return }
        used()
        logTap("start", view.workout.id, target.id, nil, nil, nil)
        state.confirmation = nil
        redraw(after: [tapGuardMs])
        commit(queue.start(workout: view.workout.id, set: target.id,
                           atMs: scheduler.nowMs + (exercise.timed ? WatchWorkout.timerLeadMs : 0)))
        buzzer.buzz(.confirm)
    }

    /// Cancels the running time: the set stays to do.
    public func cancel(setId: String? = nil) {
        guard let (view, target) = tapped(setId), target.startedMs != nil, !lockedTimer(target) else { return }
        cancelledAt = scheduler.elapsedMs
        used()
        undoSet(view.workout.id, target)
    }

    /// The reps wheel was turned by hand.
    public func turned(reps: Int?) {
        guard let set = state.view?.currentSet else { return }
        log?.event("turn", [("reps", .of(reps)), ("load", .null)])
        state.turned = TurnedReps(setId: set.id, planned: set.reps, reps: reps)
        used()
        onChange?()
    }

    /// The load wheel was turned by hand.
    public func turned(load: Double?) {
        guard let set = state.view?.currentSet else { return }
        log?.event("turn", [("reps", .null), ("load", .of(load))])
        state.turnedLoad = TurnedLoad(setId: set.id, planned: set.load, load: load)
        used()
        onChange?()
    }

    private func tapped(_ setId: String?) -> (WatchView, SnapshotSet)? {
        // The second tap of a double tap on "Start" of the routine.
        if let begun = state.begunAtElapsedMs, scheduler.elapsedMs - begun < tapGuardMs { return nil }
        guard let view = state.view, let set = view.currentSet, setId == nil || setId == set.id else { return nil }
        return (view, set)
    }

    private func undoNow() -> UndoButton {
        undoButton(state.confirmation, view: state.view, nowElapsedMs: scheduler.elapsedMs)
    }

    private func lockedTimer(_ set: SnapshotSet) -> Bool {
        set.startedMs.map { HeldTimer(startedMs: $0, nowMs: scheduler.nowMs).locked } ?? false
    }

    private func undoSet(_ workout: String, _ target: SnapshotSet) {
        logTap("undo", workout, target.id, nil, nil, nil)
        // Cancelling a time keeps what was turned: it is the same set still.
        if target.done {
            state.confirmation = nil
            state.turned = nil
            state.turnedLoad = nil
        }
        commit(queue.undo(workout: workout, set: target.id, atMs: scheduler.nowMs))
    }

    private func logTap(_ action: String, _ workout: String, _ set: String, _ load: Double?, _ reps: Int?,
                        _ durationS: Int?) {
        var fields: [(String, LogValue)] = [
            ("action", .string(action)), ("workout", .string(workout)), ("set", .string(set)),
            ("load", .of(load)), ("reps", .of(reps)),
        ]
        if let durationS { fields.append(("duration_s", .of(durationS))) }
        log?.event("tap", fields)
    }

    /// Stores the event before it is shown or sent.
    private func commit(_ next: EventQueue) {
        queue = next
        store.saveQueue(next)
        refresh()
        sendQueue()
    }

    private func sendQueue(answer: Bool = false) {
        if queue.events.isEmpty && !answer { return }
        lastSentAt = scheduler.elapsedMs
        let message = queue.message(watch: watch, routinesMadeMs: state.routines?.madeMs)
        log?.event("message", [("json", .string(message))])
        sender.send(events: message, heart: nil)
    }

    private func gapLeft(_ sentAt: Int64?) -> Int64 {
        sentAt.map { max($0 + Self.resendGapMs - scheduler.elapsedMs, 0) } ?? 0
    }

    private func used() {
        lastUsed = scheduler.elapsedMs
        store.usedAtMs = scheduler.nowMs
    }

    private func revive() {
        abandoned = false
        used()
    }

    /// The buzz of a new workout, once per workout.
    private func open() {
        guard let id = state.view?.workout.id else { return }
        if WatchOpening.shouldOpen(enabled: true, workout: id, lastShown: store.shownWorkout,
                                   screenOpen: screenOpen) {
            buzzer.buzz(.opened)
        }
        store.shownWorkout = id
    }

    // MARK: Workout session

    public func sessionStarted(startedAtMs: Int64? = nil) {
        guard var current = session, current.phase == .starting else { return }
        current.phase = .running
        current.sinceMs = startedAtMs ?? current.sinceMs
        let measured = max(scheduler.nowMs - current.sinceMs, 0)
        current.limit = scheduler.after(Self.maxMeasureMs - measured) { [weak self] in self?.expire() }
        session = current
        state.measuringSinceElapsedMs = scheduler.elapsedMs
        logSensor("on")
        updateMotion()
        updateAlerts()
        onChange?()
    }

    /// The session could not start, or stopped by itself.
    public func sessionFailed() {
        guard var current = session, current.phase == .starting || current.phase == .running else { return }
        current.limit?.cancel()
        current.phase = .failed
        session = current
        logSensor("refused")
        stopMeasuring(current.workoutId)
        updateMotion()
        updateAlerts()
        onChange?()
    }

    private func expire() {
        guard var current = session, current.phase == .running else { return }
        current.phase = .expired
        session = current
        endSession(current, phase: .running, save: true)
        updateMotion()
        updateAlerts()
        onChange?()
    }

    private func updateSession() {
        let workout = state.view?.workout.id
        if let current = session, current.workoutId != workout {
            session = nil
            if current.phase == .starting || current.phase == .running {
                let long = current.phase == .running && scheduler.nowMs - current.sinceMs >= Self.savedSessionMs
                endSession(current, phase: current.phase, save: long && !abandoned && state.ended?.deleted != true)
            }
        }
        if session == nil, let workout {
            session = Session(workoutId: workout, phase: .starting, sinceMs: scheduler.nowMs)
            sessions.begin(workout)
        }
    }

    private func endSession(_ ended: Session, phase: SessionPhase, save: Bool) {
        ended.limit?.cancel()
        stopMeasuring(ended.workoutId)
        if phase == .running { logSensor("off") }
        sessions.end(save: save)
    }

    private func logSensor(_ state: String) {
        log?.event("heart_sensor", [("state", .string(state))])
    }

    // MARK: Speed of the pushes

    /// The accelerometer is on only while such a set is due and the session keeps the app running, so never
    /// longer than the session. Again with the same set changes nothing.
    private func updateMotion() {
        let next = WatchWorkout.toMeasure(state.view)
        if next?.id != measured {
            measured = next?.id
            log?.event("set", [("set", .of(next?.id)), ("reps", .of(next?.reps))])
            // Also a set confirmed on the phone: what came before is not of the next one.
            motion.clear()
        }
        let wanted = next != nil && session?.phase == .running
        if wanted && !motionOn {
            motionOn = motion.start()
            log?.event("sensors", [("state", .string(motionOn ? "on" : "refused"))])
            if motionOn {
                motionCheck = scheduler.every(Self.motionCheckMs) { [weak self] in self?.checkMotion() }
            }
        } else if !wanted && motionOn {
            motionOn = false
            motionCheck?.cancel()
            motionCheck = nil
            motion.stop()
            log?.event("sensors", [("state", .string("off"))])
        }
    }

    private func measuredPushes(_ setId: String, reps: Int?) -> [WatchPush] {
        guard motionOn, setId == measured, let reps else { return [] }
        let found = motion.pushes(reps: reps)
        log?.event("pushes", [("set", .string(setId)), ("reps", .of(reps)), ("found", .of(found.count))])
        return found
    }

    /// Writes only a period with samples missing.
    private func checkMotion() {
        let samples = motion.takeSamples()
        if samples >= Self.minSamples { return }
        log?.event("gap", [("samples", .of(samples)), ("period_ms", .int(Self.motionCheckMs))])
    }

    // MARK: Heart rate

    /// A reading of the sensor, `atMs` when it was measured (Unix time).
    public func heartReading(bpm: Double, atMs: Int64) {
        guard let session, session.phase == .starting || session.phase == .running else { return }
        let kept = bpm > 0 && bpm < Self.maxBpm
        log?.event("heart", [("at_ms", .int(atMs)), ("bpm", .double(bpm)), ("kept", .bool(kept))])
        // The last value of before, which the system may hand out on starting.
        guard kept, atMs >= session.sinceMs else { return }
        // An older one, handed out late, is only sampled.
        let age = max(scheduler.nowMs - atMs, 0)
        let atElapsed = scheduler.elapsedMs - age
        if age < heartFreshMs && atElapsed >= (state.heart?.atElapsedMs ?? .min) {
            let reading = LiveReading(bpm: Int(bpm.rounded()), atMs: atMs)
            latest = reading
            state.heart = HeartReading(bpm: reading.bpm, atElapsedMs: atElapsed)
        }
        keep(sampler.add(atMs: atMs, bpm: bpm), session.workoutId)
        onChange?()
    }

    private func stopMeasuring(_ workoutId: String) {
        keep(sampler.finish(), workoutId)
        latest = nil
        state.heart = nil
        state.measuringSinceElapsedMs = nil
    }

    /// Stores a sample before it can be sent.
    private func keep(_ sample: HeartSample?, _ workoutId: String) {
        guard let sample, sample.time > heart.lastTime else { return }
        heart.append(workout: workoutId, sample: sample)
        if !store.appendHeart(HeartEntry(workout: workoutId, sample: sample)) { store.saveHeart(heart) }
    }

    /// Drops what is acknowledged; true when that was only a part, so the rest is to be sent.
    private func acknowledgeHeart(_ time: Int64?) -> Bool {
        let left = heart.acknowledge(time)
        if left == heart { return false }
        let dropped = left.entries.count < heart.entries.count
        heart = left
        store.saveHeart(left)
        return dropped && !left.entries.isEmpty
    }

    private func sendHeart() {
        guard let message = heart.message(watch: watch) else { return }
        lastHeartSentAt = scheduler.elapsedMs
        log?.event("message", [("json", .string(message))])
        sender.send(events: nil, heart: message)
    }

    /// Just after each window of the samples.
    private func planHeartTick() {
        var intoWindow = scheduler.nowMs % HeartSampler.windowMs
        if intoWindow < 0 { intoWindow += HeartSampler.windowMs }
        heartTick = scheduler.after(HeartSampler.windowMs - intoWindow + Self.tickSlackMs) { [weak self] in
            self?.tickHeart()
        }
    }

    /// Stores the window that is over, sends the live value and, once a minute, the samples.
    private func tickHeart() {
        if let session, session.phase == .running || session.phase == .starting {
            keep(sampler.flush(nowMs: scheduler.nowMs), session.workoutId)
        }
        if sender.isReachable, let latest, let shown = state.heart,
           scheduler.elapsedMs - shown.atElapsedMs < heartFreshMs {
            let message = WatchLive.message(watch: watch, reading: latest)
            log?.event("message", [("json", .string(message))])
            sender.send(live: message)
        }
        if lastHeartSentAt.map({ scheduler.elapsedMs - $0 >= Self.heartPeriodMs }) ?? true { sendHeart() }
        planHeartTick()
        onChange?()
    }

    // MARK: Showing

    private func refresh() {
        state.view = abandoned ? nil : shown()
        // Another workout: what was said of the one finished here is over.
        if let now = state.view?.workout.id, now != state.ended?.workoutId { state.ended = nil }
        updateSession()
        updateMotion()
        runTimers(state.view != nil)
        scheduleRest(state.view?.restEndMs)
        let timed = WatchWorkout.running(state.view)
        time(timed?.startedMs, timed?.goalS, cardio: WatchWorkout.cardioRuns(state.view))
        signalDistanceGoal()
        updateAlerts()
        onChange?()
    }

    private func runTimers(_ run: Bool) {
        if !run {
            heartTick?.cancel()
            heartTick = nil
            lifetime?.cancel()
            lifetime = nil
        } else if heartTick == nil {
            planHeartTick()
            lifetime = scheduler.every(Self.lifetimePeriodMs) { [weak self] in self?.checkLifetime() }
        }
    }

    private func checkLifetime() {
        if sender.isReachable { used() }
        guard WatchLifetime.isAbandoned(now: scheduler.elapsedMs, hasWorkout: state.view != nil,
                                        reachable: sender.isReachable, lastUsed: lastUsed) else { return }
        // Queue and samples stay stored.
        abandoned = true
        refresh()
    }

    private func redraw(after delays: [Int64]) {
        redraws.forEach { $0.cancel() }
        redraws = delays.map { delay in scheduler.after(delay) { [weak self] in self?.onChange?() } }
    }

    // MARK: Signals

    private func scheduleRest(_ endMs: Int64?) {
        if endMs == restScheduled { return }
        restTimer?.cancel()
        restTimer = nil
        restScheduled = endMs
        guard let endMs else { return }
        let left = endMs &- scheduler.nowMs
        if left <= 0 {
            signalRest(endMs)
        } else if left <= Self.maxTimedMs {
            restTimer = scheduler.after(left) { [weak self] in
                self?.signalRest(endMs)
                self?.onChange?()
            }
        }
    }

    /// Not for a rest that ended a while ago, and only once when the phone moves the end a little.
    private func signalRest(_ endMs: Int64) {
        if scheduler.nowMs &- endMs > Self.lateLimitMs { return }
        if let restSignalled, abs(endMs &- restSignalled) < Self.lateLimitMs { return }
        restSignalled = endMs
        buzzer.buzz(.restOver)
    }

    /// A distance goal comes with a snapshot, not at a time: signalled with the first one that has it.
    private func signalDistanceGoal() {
        guard WatchWorkout.cardioRuns(state.view), let set = state.view?.currentSet,
              WatchCardio.distanceGoalDue(set, signalled: store.goalSignalled == set.id) else { return }
        store.goalSignalled = set.id
        buzzer.buzz(.goalReached)
    }

    /// The time of a timed or cardio set, the latter signalled only at its goal; nil `startedMs` when none runs. The same times again change nothing.
    private func time(_ startedMs: Int64?, _ goalS: Int?, cardio: Bool) {
        if startedMs == timer?.startedMs && (startedMs == nil || goalS == timer?.goalS) { return }
        timerDue?.cancel()
        timerDue = nil
        timer = startedMs.map { ($0, goalS, cardio) }
        armTimer()
    }

    private func armTimer() {
        guard let (startedMs, goalS, cardio) = timer else { return }
        let now = scheduler.nowMs
        if let past = WatchWorkout.signalTimes(startedMs: startedMs, goalS: goalS, atStart: !cardio).last(where: { $0 <= now }) {
            signalTimer(past)
        }
        guard let next = WatchWorkout.nextSignalMs(startedMs: startedMs, goalS: goalS, nowMs: now, atStart: !cardio),
              next - now <= (cardio ? Self.maxCardioMs : Self.maxTimedMs) else { return }
        timerDue?.cancel()
        timerDue = scheduler.after(next - now) { [weak self] in
            self?.signalTimer(next)
            self?.armTimer()
            self?.onChange?()
        }
    }

    /// Not for a time long past, and each only once: unlike a rest end, the goal of a short hold can be within
    /// seconds of its start.
    private func signalTimer(_ atMs: Int64) {
        if scheduler.nowMs &- atMs > Self.lateLimitMs { return }
        if let timerSignalled, atMs < timerSignalled &+ Self.sameSignalMs { return }
        timerSignalled = atMs
        buzzer.buzz(atMs == timer?.startedMs ? .timerStart : .goalReached)
    }

    /// Notifications stand in for the signals while no session keeps the app running.
    private func updateAlerts() {
        var wanted: [WatchAlert: Int64] = [:]
        if session?.phase != .running {
            let now = scheduler.nowMs
            if let end = state.view?.restEndMs, end > now { wanted[.restOver] = end }
            if let set = WatchWorkout.running(state.view), let started = set.startedMs, let goal = set.goalS,
               goal > 0 {
                let at = started &+ Int64(goal) &* 1_000
                if at > now { wanted[.goalReached] = at }
            }
        }
        for alert in WatchAlert.allCases where wanted[alert] != alerts[alert] {
            if let at = wanted[alert] {
                alerting.schedule(alert, atMs: at)
            } else {
                alerting.cancel(alert)
            }
        }
        alerts = wanted
    }
}
