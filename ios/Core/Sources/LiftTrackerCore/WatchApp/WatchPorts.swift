// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

// What the watch app gives the workout controller.

/// The last snapshot taken, with the number the phone gave it.
public struct StoredSnapshot: Equatable, Sendable {
    public var json: String
    public var version: Int64

    public init(json: String, version: Int64) {
        self.json = json
        self.version = version
    }
}

/// What outlives the watch app. A save is done when it returns.
@MainActor
public protocol WatchStoring: AnyObject {
    /// Made at the first launch.
    var watchId: String { get }
    func loadQueue() -> EventQueue
    func saveQueue(_ queue: EventQueue)
    func loadSnapshot() -> StoredSnapshot?
    func saveSnapshot(_ snapshot: StoredSnapshot)
    /// The routines ready to start, as received.
    func loadRoutines() -> String?
    func saveRoutines(_ json: String)
    /// The workout started on this watch, as a snapshot, until the phone has it.
    func loadOwn() -> String?
    /// Nil deletes it.
    func saveOwn(_ json: String?)
    func loadHeart() -> HeartBuffer
    /// False when it could not be appended: the whole buffer is saved then.
    func appendHeart(_ entry: HeartEntry) -> Bool
    func saveHeart(_ buffer: HeartBuffer)
    /// When the workout was used last, wall clock; 0 before.
    var usedAtMs: Int64 { get set }
    /// Id of the workout shown last.
    var shownWorkout: String? { get set }
    /// Prepared workouts started since the routines were made: their id and when.
    var begunRoutines: [String: Int64] { get set }
    /// The person has opened the question on finishing: the hint is no longer needed.
    var finishLearned: Bool { get set }
    /// The person has opened the list of the workout: its hint is no longer needed.
    var listLearned: Bool { get set }
    /// Id of the set whose distance goal was signalled last.
    var goalSignalled: String? { get set }
}

/// The way to the phone.
@MainActor
public protocol WatchSending: AnyObject {
    var isReachable: Bool { get }
    /// An interactive message when reachable, else the application context, which keeps the latest of each:
    /// nil leaves the one there as it is.
    func send(events: String?, heart: String?)
    /// The live value: an interactive message only.
    func send(live: String)
}

public enum WatchSignal: Equatable, Sendable {
    case restOver
    /// The time of a timed set starts.
    case timerStart
    case goalReached
    /// A set was confirmed, or its time was started by a tap.
    case confirm
    /// A new workout arrived while its screen was not open.
    case opened
}

@MainActor
public protocol WatchBuzzing: AnyObject {
    func buzz(_ signal: WatchSignal)
}

/// The workout session, which keeps the app running and measures the heart rate. It answers `begin` with
/// `sessionStarted` or `sessionFailed` of the controller.
@MainActor
public protocol WatchSessioning: AnyObject {
    func begin(_ workoutId: String)
    /// `save`: into Apple Health; otherwise thrown away.
    func end(save: Bool)
}

/// The accelerometer, kept for the speed of the pushes (`docs/push-speed.md`).
@MainActor
public protocol WatchMotionSensing: AnyObject {
    /// False when the watch gives no acceleration.
    func start() -> Bool
    /// Also forgets what was kept.
    func stop()
    func clear()
    /// The pushes of the set of `reps` just done; empty when they are not clear.
    func pushes(reps: Int) -> [WatchPush]
    /// How many samples came since the last call.
    func takeSamples() -> Int
}

public enum WatchAlert: Hashable, CaseIterable, Sendable {
    case restOver
    case goalReached
}

/// Local notifications, for when no workout session keeps the app running.
@MainActor
public protocol WatchAlerting: AnyObject {
    /// Replaces the pending one of the same kind.
    func schedule(_ alert: WatchAlert, atMs: Int64)
    func cancel(_ alert: WatchAlert)
}
