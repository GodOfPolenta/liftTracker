// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A set ticked, or unticked, on the watch.
public struct WatchTick: Equatable, Sendable {
    public var workout: String
    public var set: String
    public var done: Bool
    /// How long ago the watch says it was made, never below 0.
    public var agoMs: Int64

    public init(workout: String, set: String, done: Bool, agoMs: Int64) {
        self.workout = workout
        self.set = set
        self.done = done
        self.agoMs = agoMs
    }
}

/// The `done` and `undo` of the messages of the watch that the app acts on by itself
/// (docs/treadmill.md, "One press to end"). The watch sends events again until the page has
/// them, so each one counts only once. Not thread safe.
public struct WatchTicks {
    private static let maxAgeMs: Int64 = 30_000
    private static let maxSkewMs: Int64 = 30_000
    private static let remembered = 500

    private var seen: Set<WatchEvent> = []
    private var order: [WatchEvent] = []

    public init() {}

    /// In the order of the message; empty for a message that is not events or is malformed.
    public mutating func read(_ message: String, nowMs: Int64) -> [WatchTick] {
        guard let events = EventQueue.parseEvents(message) else { return [] }
        return events.compactMap { event in
            // Only these tick: the start of a timed set, `begin` and `end` do not.
            guard event.type == .done || event.type == .undo, let set = event.set else { return nil }
            // What identifies it: the rest may be written differently when it is sent again.
            var key = event
            key.load = nil
            key.reps = nil
            key.pushes = []
            key.durationS = nil
            guard seen.insert(key).inserted else { return nil }
            order.append(key)
            if order.count > WatchTicks.remembered { seen.remove(order.removeFirst()) }
            let done = event.type == .done
            // An old or impossible tick leaves the belt alone; an untick is always heard.
            let timely = event.atMs >= nowMs - WatchTicks.maxAgeMs && event.atMs <= nowMs + WatchTicks.maxSkewMs
            if done && !timely { return nil }
            let (ago, overflow) = nowMs.subtractingReportingOverflow(event.atMs)
            return WatchTick(workout: event.workout, set: set, done: done, agoMs: overflow ? 0 : max(ago, 0))
        }
    }
}
