// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// How long the button offers to undo, and how long it ignores taps after a confirmation.
public let undoWindowMs: Int64 = 4_000
public let tapGuardMs: Int64 = 800

/// How long "Stop the recording?" waits for an answer.
public let stopQuestionMs: Int64 = 6_000

/// How old a heart rate may be and still be shown or sent as the current one.
public let heartFreshMs: Int64 = 10_000

/// How long after its start a timed set keeps the screen on and is redrawn each second in ambient mode.
public let timerAwakeMs: Int64 = 10 * 60 * 1_000

private let msPerS: Int64 = 1_000

/// `sets[].type` of a warm-up set in the snapshot.
private let warmupType = "warmup"

public enum UndoButton: Equatable, Sendable {
    /// Nothing to undo: the button confirms.
    case none
    /// Shown, but a tap does nothing yet.
    case locked
    case ready
}

/// The set confirmed last on this watch, which the button can still undo for a moment.
public struct SetConfirmation: Equatable, Sendable {
    public var workoutId: String
    public var setId: String
    /// Monotonic time of the tap.
    public var atElapsedMs: Int64

    public init(workoutId: String, setId: String, atElapsedMs: Int64) {
        self.workoutId = workoutId
        self.setId = setId
        self.atElapsedMs = atElapsedMs
    }
}

/// The reps the person turned to by hand, kept while the workout screen is not drawn.
public struct TurnedReps: Equatable, Sendable {
    public var setId: String
    /// The reps of the set when they were turned: a new value from the phone replaces the hand's.
    public var planned: Int?
    public var reps: Int?

    public init(setId: String, planned: Int?, reps: Int?) {
        self.setId = setId
        self.planned = planned
        self.reps = reps
    }
}

/// The load the person turned to by hand, kept while the workout screen is not drawn.
public struct TurnedLoad: Equatable, Sendable {
    public var setId: String
    /// The load of the set when it was turned: a new value from the phone replaces the hand's.
    public var planned: Double?
    public var load: Double?

    public init(setId: String, planned: Double?, load: Double?) {
        self.setId = setId
        self.planned = planned
        self.load = load
    }
}

/// A heart rate just read; `atElapsedMs` is monotonic.
public struct HeartReading: Equatable, Sendable {
    public var bpm: Int
    public var atElapsedMs: Int64

    public init(bpm: Int, atElapsedMs: Int64) {
        self.bpm = bpm
        self.atElapsedMs = atElapsedMs
    }
}

/// What the screen is drawn from.
public struct WorkoutState: Equatable, Sendable {
    public var view: WatchView?
    /// The phone is reachable.
    public var connected: Bool
    public var confirmation: SetConfirmation?
    /// The user did not allow something the app needs.
    public var permissionMissing: Bool
    public var error: String?
    /// The heart rate read last, while measuring.
    public var heart: HeartReading?
    /// Since when (monotonic) the workout session is measuring, or nil.
    public var measuringSinceElapsedMs: Int64?
    public var turned: TurnedReps?
    public var turnedLoad: TurnedLoad?
    public var routines: WatchRoutines?
    /// Ids of the prepared workouts started since the list was made.
    public var begun: Set<String> = []
    /// The workout finished on this watch, until the screen has said so.
    public var ended: EndedHere?
    /// Since when (monotonic) a hint is shown, and for which workout: at most one in each.
    public var hintAtElapsedMs: Int64?
    public var hintWorkout: String?
    /// The hint is the one on the list, not the one on how to finish.
    public var hintOfList = false
    /// When (monotonic) a workout was started here: the button under the finger waits a moment.
    public var begunAtElapsedMs: Int64?

    public init(view: WatchView? = nil, connected: Bool = false, confirmation: SetConfirmation? = nil,
                permissionMissing: Bool = false, error: String? = nil, heart: HeartReading? = nil,
                measuringSinceElapsedMs: Int64? = nil, turned: TurnedReps? = nil, turnedLoad: TurnedLoad? = nil) {
        self.view = view
        self.connected = connected
        self.confirmation = confirmation
        self.permissionMissing = permissionMissing
        self.error = error
        self.heart = heart
        self.measuringSinceElapsedMs = measuringSinceElapsedMs
        self.turned = turned
        self.turnedLoad = turnedLoad
    }
}

/// The running rest in whole seconds; `leftS` 0 means it has ended.
public struct RestCountdown: Equatable, Sendable {
    public var leftS: Int64
    public var totalS: Int64

    public init(leftS: Int64, totalS: Int64) {
        self.leftS = leftS
        self.totalS = totalS
    }

    public var fraction: Double { totalS > 0 ? Double(leftS) / Double(totalS) : 0 }

    /// What will be left at the next second: where a ring that flows is heading.
    public var fractionAhead: Double { totalS > 0 ? Double(max(leftS - 1, 0)) / Double(totalS) : 0 }
}

/// How long until the countdown shows another second, or nil when no rest is running.
public func nextRestChangeMs(restEndMs: Int64?, nowMs: Int64) -> Int64? {
    guard let restEndMs else { return nil }
    let leftMs = restEndMs &- nowMs
    return leftMs > 0 ? (leftMs - 1) % msPerS + 1 : nil
}

/// How long until a running time shows another second, or nil without one and once it keeps nothing awake.
public func nextTimerChangeMs(startedMs: Int64?, nowMs: Int64) -> Int64? {
    guard let startedMs else { return nil }
    let since = nowMs &- startedMs
    if since >= timerAwakeMs { return nil }
    // Before the start the number counts down, after it up.
    return since < 0 ? (-since - 1) % msPerS + 1 : msPerS - since % msPerS
}

/// The time of a timed set, running or about to.
public struct HeldTimer: Equatable, Sendable {
    /// Seconds to the start, 0 once it has started.
    public var leadS: Int64
    /// Whole seconds since the start.
    public var heldS: Int64
    /// Just tapped: the button ignores a second tap.
    public var locked: Bool
    public var keepScreenOn: Bool

    public init(leadS: Int64, heldS: Int64, locked: Bool, keepScreenOn: Bool) {
        self.leadS = leadS
        self.heldS = heldS
        self.locked = locked
        self.keepScreenOn = keepScreenOn
    }

    init(startedMs: Int64, nowMs: Int64) {
        let since = nowMs &- startedMs
        let sinceLead = since &+ WatchWorkout.timerLeadMs
        self.init(
            leadS: (max(-since, 0) + msPerS - 1) / msPerS,
            heldS: max(since, 0) / msPerS,
            locked: sinceLead >= 0 && sinceLead < tapGuardMs,
            keepScreenOn: since < timerAwakeMs
        )
    }
}

/// The set to do, ready to draw.
public struct SetToDo: Equatable, Sendable {
    public var workoutId: String
    public var setId: String
    public var exercise: String
    public var label: String
    public var warmup: Bool
    public var target: String?
    public var weighted: Bool
    public var loadLabel: String
    public var repsLabel: String
    public var load: Double?
    public var reps: Int?
    public var loadOptions: [Double?]
    public var repsOptions: [Int?]
    public var rest: RestCountdown?
    /// What the reps wheel and the ambient screen show.
    public var shownReps: Int?
    /// What the load wheel and the ambient screen show.
    public var shownLoad: Double?
    /// The exercise has no reps: none are shown. Otherwise a set is not confirmed without them.
    public var noReps: Bool
    /// "Superset 1/2"; nil for an exercise on its own.
    public var group: String?
    /// Held for a time: started and stopped instead of confirmed.
    public var timed: Bool
    /// Seconds to hold, nil without a goal.
    public var goalS: Int?
    /// Nil while not running.
    public var timer: HeldTimer?
    /// A machine session is being recorded for it.
    public var recording: Bool
    /// Of a set of a cardio exercise, which has its own screen.
    public var cardio: CardioState?
    /// The exercise after this set, when it is another one.
    public var next: NextExercise?
    /// File of the icon of its exercise, when none of the sets of that is done: a new one, shown for a moment.
    public var picture: String?

    public func missingReps(_ picked: Int?) -> Bool { !noReps && picked == nil }

    /// What a tap on the check mark does, with `picked` reps on the wheel.
    public func checkTap(_ picked: Int?) -> CheckTap {
        if missingReps(picked) { return .pickReps }
        return recording ? .askStop : .confirm
    }
}

public enum CheckTap: Sendable {
    /// Without reps the set would be empty.
    case pickReps
    /// Confirming would end the recording: asked first.
    case askStop
    case confirm
}

/// What a line on top explains for a moment, until the person has done it once.
public enum WorkoutHint: Equatable, Sendable {
    case none
    /// Swipe right to finish.
    case finish
    /// Swipe left to see the exercises.
    case list
}

/// Everything the workout screen draws.
public struct WorkoutScreenState: Equatable, Sendable {
    public var hasWorkout: Bool
    /// Nil with a workout when every set is done.
    public var set: SetToDo?
    public var connected: Bool
    public var undo: UndoButton
    public var permissionMissing: Bool
    public var error: String?
    /// The current heart rate, or nil without a fresh reading.
    public var bpm: Int?
    /// Measuring, but nothing was read for too long: the strap is likely loose.
    public var heartMissing: Bool
    /// The watch offers to finish the workout.
    public var canFinish: Bool
    public var workoutId: String?
    public var doneSets: Int
    public var totalSets: Int
    /// Minutes trained, or nil when the start is not known.
    public var trainedMin: Int?
    /// For a moment in place of the lines above the wheels.
    public var hint: WorkoutHint
    /// Just started on this watch: the button where "Start" was takes no tap yet.
    public var justBegun: Bool
    public var ended: EndedScreen

    /// The heart rate, when it is the large number of the screen: on cardio, but while a rest counts down.
    public var largeBpm: Int? { self.set?.cardio != nil && (self.set?.rest?.leftS ?? 0) <= 0 ? bpm : nil }
}

public func undoButton(_ confirmation: SetConfirmation?, view: WatchView?, nowElapsedMs: Int64) -> UndoButton {
    guard let confirmation, let view, confirmation.workoutId == view.workout.id else { return .none }
    // While a time runs the button stops it, as while a cardio set is recorded.
    if WatchWorkout.running(view) != nil || WatchWorkout.cardioRuns(view) { return .none }
    // The phone or an earlier tap may have unticked it already.
    if !view.workout.sets.contains(where: { $0.id == confirmation.setId && $0.done }) { return .none }
    let since = nowElapsedMs - confirmation.atElapsedMs
    if since >= undoWindowMs { return .none }
    return since < tapGuardMs ? .locked : .ready
}

public func workoutScreenState(_ state: WorkoutState, nowMs: Int64, nowElapsedMs: Int64) -> WorkoutScreenState {
    var bpm: Int?
    if let heart = state.heart, state.view != nil, nowElapsedMs - heart.atElapsedMs < heartFreshMs {
        bpm = heart.bpm
    }
    return WorkoutScreenState(
        hasWorkout: state.view != nil,
        set: state.view.flatMap { setToDo($0, nowMs, state.turned, state.turnedLoad) },
        connected: state.connected,
        undo: undoButton(state.confirmation, view: state.view, nowElapsedMs: nowElapsedMs),
        permissionMissing: state.permissionMissing,
        error: state.error,
        bpm: bpm,
        heartMissing: heartMissing(state, nowElapsedMs),
        canFinish: state.view?.canFinish ?? false,
        workoutId: state.view?.workout.id,
        doneSets: state.view?.doneSets ?? 0,
        totalSets: state.view?.workout.sets.count ?? 0,
        trainedMin: state.view?.workout.startedMs.map { Int(clamping: max(nowMs &- $0, 0) / 60_000) },
        hint: hint(state, nowElapsedMs),
        justBegun: state.view != nil && within(state.begunAtElapsedMs, nowElapsedMs, tapGuardMs),
        ended: endedScreen(state.ended, hasWorkout: state.view != nil, nowElapsedMs: nowElapsedMs)
    )
}

private func hint(_ state: WorkoutState, _ nowElapsedMs: Int64) -> WorkoutHint {
    guard let view = state.view, within(state.hintAtElapsedMs, nowElapsedMs, hintMs) else { return .none }
    if state.hintOfList { return .list }
    return view.canFinish ? .finish : .none
}

private func within(_ since: Int64?, _ now: Int64, _ span: Int64) -> Bool {
    since.map { now - $0 < span } ?? false
}

/// Counted from the last reading, or from when measuring began if that is later.
private func heartMissing(_ state: WorkoutState, _ nowElapsedMs: Int64) -> Bool {
    guard state.view != nil, let since = state.measuringSinceElapsedMs else { return false }
    return nowElapsedMs - max(since, state.heart?.atElapsedMs ?? since) >= heartFreshMs
}

private func setToDo(_ view: WatchView, _ nowMs: Int64, _ turnedReps: TurnedReps?,
                     _ turnedLoad: TurnedLoad?) -> SetToDo? {
    guard let set = view.currentSet else { return nil }
    let exercise = view.workout.exercises[set.ex]
    let rest = view.restEndMs.map { end -> RestCountdown in
        let leftS = (max(end &- nowMs, 0) + msPerS - 1) / msPerS
        return RestCountdown(leftS: leftS, totalS: max(Int64(view.restS), leftS))
    }
    let loadOptions = WatchWorkout.loadOptions(list: WatchWorkout.loads(of: set, in: view.workout), current: set.load)
    var shownReps = set.reps
    if let turnedReps, turnedReps.setId == set.id, turnedReps.planned == set.reps { shownReps = turnedReps.reps }
    var shownLoad = set.load
    if let turnedLoad, turnedLoad.setId == set.id, turnedLoad.planned == set.load,
       loadOptions.contains(turnedLoad.load) {
        shownLoad = turnedLoad.load
    }
    return SetToDo(
        workoutId: view.workout.id,
        setId: set.id,
        exercise: exercise.name,
        label: set.label,
        warmup: set.type == warmupType,
        target: set.target,
        weighted: exercise.weighted,
        loadLabel: exercise.loadLabel,
        repsLabel: exercise.repsLabel,
        load: set.load,
        reps: set.reps,
        loadOptions: loadOptions,
        repsOptions: WatchWorkout.repsOptions(current: set.reps),
        // A recording without its start leaves the rest of the snapshot as it is.
        rest: exercise.cardio && WatchCardio.running(set) ? nil : rest,
        shownReps: shownReps,
        shownLoad: shownLoad,
        noReps: exercise.noReps || exercise.timed || exercise.cardio,
        group: exercise.group,
        timed: exercise.timed,
        goalS: set.goalS,
        timer: exercise.timed ? set.startedMs.map { HeldTimer(startedMs: $0, nowMs: nowMs) } : nil,
        recording: set.recording,
        cardio: exercise.cardio ? CardioState(set, exercise, nowMs: nowMs) : nil,
        next: exercise.cardio ? nil : WatchList.next(view),
        picture: exercise.cardio || exercise.timed && set.startedMs != nil
            || view.workout.sets.contains { $0.ex == set.ex && $0.done } ? nil : exercise.icon
    )
}
