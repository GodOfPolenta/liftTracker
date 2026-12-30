// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// What the watch shows: the last snapshot with the queue applied on top.
public struct WatchView: Equatable, Sendable {
    public var workout: SnapshotWorkout
    /// Index of the set to do, the first not done; nil when all are done.
    public var current: Int?
    /// End of the running rest, which may be in the past; nil without one.
    public var restEndMs: Int64?
    /// Length of that rest, 0 when unknown; for the progress arc.
    public var restS: Int
    /// Id of the set done last.
    public var lastDone: String?
    /// Started on this watch and not yet acknowledged by the phone.
    public var own: Bool

    public init(workout: SnapshotWorkout, current: Int?, restEndMs: Int64?, restS: Int, lastDone: String?,
                own: Bool = false) {
        self.workout = workout
        self.current = current
        self.restEndMs = restEndMs
        self.restS = restS
        self.lastDone = lastDone
        self.own = own
    }

    /// Whether the watch offers to finish the workout.
    public var canFinish: Bool { own || workout.canEnd }

    public var doneSets: Int { workout.sets.filter(\.done).count }

    /// The set to do, or nil when all are done.
    public var currentSet: SnapshotSet? {
        guard let current, workout.sets.indices.contains(current) else { return nil }
        return workout.sets[current]
    }
}

/// The rules of `docs/watch-protocol.md` for the watch.
public enum WatchWorkout {
    private static let fallbackStep = 2.5
    private static let fallbackMinTop = 100.0
    private static let fallbackMaxTop = 1_000.0
    private static let maxReps = 100
    private static let msPerS: Int64 = 1_000

    /// From the tap to the start of the time of a timed set, to get into position.
    public static let timerLeadMs: Int64 = 5_000

    /// Nil when no workout is in progress.
    public static func view(snapshot: WatchSnapshot?, queue: EventQueue, watch: String) -> WatchView? {
        guard let snapshot, let workout = snapshot.workout else { return nil }
        var applied = Applied(workout)
        let ack = snapshot.acks[watch] ?? 0
        for event in queue.events where event.seq > ack && event.workout == workout.id {
            applied.apply(event)
        }
        var sets = applied.sets
        // Only the set to do can be running, and then there is no rest.
        let current = sets.firstIndex { !$0.done }
        for index in sets.indices where index != current { sets[index].startedMs = nil }
        if let current, sets[current].startedMs != nil {
            applied.restEndMs = nil
            applied.restS = 0
        }
        var shown = workout
        shown.sets = sets
        return WatchView(
            workout: shown,
            current: current,
            restEndMs: applied.restEndMs,
            restS: applied.restS,
            lastDone: applied.lastDone ?? sets.last { $0.done }?.id
        )
    }

    private struct Applied {
        var sets: [SnapshotSet]
        var restEndMs: Int64?
        var restS: Int
        var lastDone: String?

        init(_ workout: SnapshotWorkout) {
            sets = workout.sets
            restEndMs = workout.restEndMs
            restS = workout.sets.last { $0.done }?.restS ?? 0
        }

        mutating func apply(_ event: WatchEvent) {
            guard let index = sets.firstIndex(where: { $0.id == event.set }) else { return }
            switch event.type {
            case .done: done(index, event)
            case .undo: undo(index)
            case .start: start(index, event)
            // Of the whole workout: what they change is in `WatchShown`.
            case .begin, .end: break
            }
        }

        private mutating func done(_ index: Int, _ event: WatchEvent) {
            let old = sets[index]
            // The first confirmation wins.
            if old.done { return }
            sets[index].load = event.load
            sets[index].reps = event.reps
            sets[index].done = true
            sets[index].startedMs = nil
            // Reps stay on their set, unless the later ones have none, or the planned reps are a range
            // (repsFollow) and the later one had the same load and reps.
            for i in (index + 1)..<sets.count {
                let later = sets[i]
                if later.done || later.ex != old.ex || later.type != old.type { continue }
                let sameLoad = later.load == old.load
                let fills = old.reps == nil && later.reps == nil
                let follows = old.repsFollow && sameLoad && later.reps == old.reps
                if sameLoad { sets[i].load = event.load }
                if fills || follows { sets[i].reps = event.reps }
            }
            restEndMs = old.restS > 0 ? event.atMs &+ Int64(old.restS) &* msPerS : nil
            restS = old.restS
            lastDone = old.id
        }

        private mutating func undo(_ index: Int) {
            let old = sets[index]
            // On a set not done it cancels a running time and nothing else.
            sets[index].startedMs = nil
            if !old.done { return }
            sets[index].done = false
            restEndMs = nil
            restS = 0
            if lastDone == old.id { lastDone = nil }
        }

        private mutating func start(_ index: Int, _ event: WatchEvent) {
            let old = sets[index]
            // The first start wins; a set that is not the one to do is never running.
            if old.done || old.startedMs != nil || index != sets.firstIndex(where: { !$0.done }) { return }
            sets[index].startedMs = event.atMs
            restEndMs = nil
            restS = 0
        }
    }

    /// The set to do when the watch is to measure its pushes, else nil.
    public static func toMeasure(_ view: WatchView?) -> SnapshotSet? {
        guard let view, let set = view.currentSet, view.workout.exercises[set.ex].speed else { return nil }
        return set
    }

    /// The set to do when its time runs or is about to, else nil.
    public static func running(_ view: WatchView?) -> SnapshotSet? {
        guard let set = view?.currentSet, set.startedMs != nil else { return nil }
        return set
    }

    /// The set to do is one of a cardio exercise and goes on, also recorded without its start.
    public static func cardioRuns(_ view: WatchView?) -> Bool {
        guard let view, let set = view.currentSet, view.workout.exercises[set.ex].cardio else { return false }
        return WatchCardio.running(set)
    }

    /// The seconds held when stopped at `nowMs`, as shown; nil below one: the start is cancelled, not a set.
    public static func heldSeconds(startedMs: Int64, nowMs: Int64) -> Int? {
        let ms = nowMs &- startedMs
        return ms < msPerS ? nil : Int(clamping: ms / msPerS)
    }

    /// When a running time signals: at its start, unless `atStart` is false as for a cardio set, and, with a goal,
    /// when that is reached.
    public static func signalTimes(startedMs: Int64, goalS: Int?, atStart: Bool = true) -> [Int64] {
        let start = atStart ? [startedMs] : []
        guard let goalS, goalS > 0 else { return start }
        return start + [startedMs &+ Int64(goalS) &* msPerS]
    }

    /// The next signal after `nowMs`, or nil when none is left or nothing runs.
    public static func nextSignalMs(startedMs: Int64?, goalS: Int?, nowMs: Int64, atStart: Bool = true) -> Int64? {
        guard let startedMs else { return nil }
        return signalTimes(startedMs: startedMs, goalS: goalS, atStart: atStart).first { $0 > nowMs }
    }

    /// The loads the picker offers: those the gym can make (`list`) and the current one. Without a list, steps
    /// of 2.5 up to twice the current load and at least 100. A nil option only while the load is not set.
    public static func loadOptions(list: [Double]?, current: Double?) -> [Double?] {
        var base = list ?? []
        if base.isEmpty {
            let top = min(max((current ?? 0) * 2, fallbackMinTop), fallbackMaxTop)
            base = (0...Int(top / fallbackStep)).map { Double($0) * fallbackStep }
        }
        let merged: [Double?] = Set(base + [current].compactMap { $0 }).sorted()
        return current == nil ? [nil] + merged : merged
    }

    /// 0 to 100 reps and the current value; a nil option only while the reps are not set.
    public static func repsOptions(current: Int?) -> [Int?] {
        let merged: [Int?] = Set(Array(0...maxReps) + [current].compactMap { $0 }).sorted()
        return current == nil ? [nil] + merged : merged
    }

    /// The loads list of the exercise of `set`, or nil when it has none.
    public static func loads(of set: SnapshotSet, in workout: SnapshotWorkout) -> [Double]? {
        guard workout.exercises.indices.contains(set.ex), let index = workout.exercises[set.ex].loads,
              workout.loads.indices.contains(index) else { return nil }
        return workout.loads[index]
    }
}
