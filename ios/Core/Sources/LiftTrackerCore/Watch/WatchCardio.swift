// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The rules of `docs/watch-protocol.md`, "Cardio", for a set of a cardio exercise.
public enum WatchCardio {
    private static let msPerS: Int64 = 1_000

    /// A recording without `started_ms` is running too: its time is not known.
    public static func running(_ set: SnapshotSet) -> Bool { set.startedMs != nil || set.recording }

    /// The goal in seconds, which counts before the one in metres.
    public static func goalSeconds(_ set: SnapshotSet) -> Int? { set.goalS.flatMap { $0 > 0 ? $0 : nil } }

    /// The goal in metres, only without one in seconds.
    public static func goalMetres(_ set: SnapshotSet) -> Double? {
        goalSeconds(set) == nil ? set.goalM.flatMap { $0 > 0 ? $0 : nil } : nil
    }

    /// How far along the goal is, 0 to 1; nil without a goal or without what it is measured by.
    public static func progress(_ set: SnapshotSet, nowMs: Int64) -> Double? {
        var done: Double?
        if let seconds = goalSeconds(set) {
            done = set.startedMs.map { Double(max(nowMs &- $0, 0) / msPerS) / Double(seconds) }
        } else if let metres = goalMetres(set) {
            done = set.distanceM.map { $0 / metres }
        }
        return done.map { min(max($0, 0), 1) }
    }

    public static func reached(_ set: SnapshotSet, nowMs: Int64) -> Bool { progress(set, nowMs: nowMs) == 1 }

    /// Whether a snapshot brings the distance goal of `set` to be signalled: at or beyond it, and not `signalled`
    /// before. A goal in seconds is signalled at its time instead (`WatchWorkout.signalTimes`).
    public static func distanceGoalDue(_ set: SnapshotSet, signalled: Bool) -> Bool {
        guard let goal = goalMetres(set), let covered = set.distanceM else { return false }
        return !signalled && covered >= goal
    }

    /// `snapshot` with `distance_m` = `metres` on the set `ref`; unknown fields stay. As it was without `metres`,
    /// for another workout or set, and when it is not a snapshot.
    public static func withDistance(_ snapshot: String, ref: SetRef, metres: Double?) -> String {
        guard let metres, case var .object(root) = WatchJSON.parse(snapshot),
              let workoutAt = root.lastIndex(where: { $0.0 == "workout" }),
              case var .object(workout) = root[workoutAt].1, isId(workout, ref.workoutId),
              let setsAt = workout.lastIndex(where: { $0.0 == "sets" }),
              case var .array(sets) = workout[setsAt].1,
              let index = sets.firstIndex(where: {
                  if case let .object(set) = $0 { return isId(set, ref.setId) }
                  return false
              }),
              case var .object(set) = sets[index] else { return snapshot }
        set.removeAll { $0.0 == "distance_m" }
        set.append(("distance_m", .plain(metres)))
        sets[index] = .object(set)
        workout[setsAt].1 = .array(sets)
        root[workoutAt].1 = .object(workout)
        return WatchJSON.object(root).text
    }

    private static func isId(_ fields: [(String, WatchJSON)], _ id: String) -> Bool {
        if case let .string(text) = fields.last(where: { $0.0 == "id" })?.1 { return text == id }
        return false
    }
}
