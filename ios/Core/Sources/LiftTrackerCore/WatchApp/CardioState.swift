// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A set of a cardio exercise (`docs/watch-protocol.md`, "Cardio"), ready to draw.
public struct CardioState: Equatable, Sendable {
    private static let kilometre = 1_000.0

    public var running: Bool
    /// Whole seconds since the start; nil when not running, or when a recording does not say.
    public var elapsedS: Int64?
    /// The goal in seconds, else the one in metres.
    public var goalS: Int?
    public var goalM: Double?
    /// Metres covered, known only while a machine is recorded.
    public var distanceM: Double?
    /// The unit a distance is shown in, and how many metres it is.
    public var distanceLabel: String
    public var distanceUnitM: Double
    /// How full the ring is, 0 to 1; nil without one.
    public var ring: Double?
    public var reached: Bool
    /// Just started by a tap: "Stop", where "Start" was, ignores a second one.
    public var locked: Bool

    init(_ set: SnapshotSet, _ exercise: SnapshotExercise, nowMs: Int64) {
        running = WatchCardio.running(set)
        let since = set.startedMs.map { nowMs &- $0 }
        elapsedS = since.map { max($0, 0) / 1_000 }
        goalS = WatchCardio.goalSeconds(set)
        goalM = WatchCardio.goalMetres(set)
        distanceM = set.distanceM
        distanceLabel = exercise.distanceLabel ?? "km"
        distanceUnitM = exercise.distanceUnitM.flatMap { $0 > 0 ? $0 : nil } ?? Self.kilometre
        // Before the start only the empty track of a time goal.
        ring = running ? WatchCardio.progress(set, nowMs: nowMs) : goalS.map { _ in 0 }
        reached = running && WatchCardio.reached(set, nowMs: nowMs)
        locked = !set.recording && since.map { (0..<tapGuardMs).contains($0) } == true
    }
}

/// How long until the time of a cardio set shows another second, or with `perMinute` another minute, however long it
/// has run; nil when none runs.
public func nextCardioChangeMs(startedMs: Int64?, nowMs: Int64, perMinute: Bool) -> Int64? {
    guard let startedMs else { return nil }
    let step: Int64 = perMinute ? 60_000 : 1_000
    let since = nowMs &- startedMs
    return since < 0 ? -since : step - since % step
}
