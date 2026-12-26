// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Hands the ticks of the watch to the recording; the messages themselves stay as they are.
///
/// Reads only the `done` and `undo` of the events message (docs/watch-protocol.md). The watch
/// sends events again until the page has them, so each one counts only once.
@MainActor
public final class WatchSetTicks {
    private static let maxAgeMs: Int64 = 30_000
    private static let maxSkewMs: Int64 = 30_000
    private static let remembered = 500

    /// What identifies an event: the rest may be written differently when it is sent again.
    private struct Event: Hashable {
        let seq: Int64
        let workout: String
        let set: String
        let type: String
        let atMs: Int64
    }

    private let recording: TreadmillRecording
    private let nowMs: @MainActor () -> Int64
    private var seen: Set<Event> = []
    private var order: [Event] = []

    public init(recording: TreadmillRecording, scheduler: Scheduler) {
        self.recording = recording
        nowMs = { scheduler.nowMs }
    }

    /// A message of the watch; one that is not events or is malformed does nothing.
    public func receive(_ message: String) {
        let now = nowMs()
        for event in Self.parse(message) {
            // The start of a timed set ticks nothing.
            if event.type == "start" || !seen.insert(event).inserted { continue }
            order.append(event)
            if order.count > Self.remembered { seen.remove(order.removeFirst()) }
            let done = event.type == "done"
            // An old or impossible tick leaves the belt alone; an untick is always heard.
            if done && (event.atMs < now - Self.maxAgeMs || event.atMs > now + Self.maxSkewMs) { continue }
            guard let ref = setRef(event.workout, event.set) else { continue }
            if done {
                recording.setDone(ref, agoMs: max(now - event.atMs, 0))
            } else {
                recording.setUndone(ref)
            }
        }
    }

    /// All the events, or none when any of them is malformed.
    private static func parse(_ message: String) -> [Event] {
        guard let root = try? JSONSerialization.jsonObject(with: Data(message.utf8), options: [.fragmentsAllowed]),
              let rows = (root as? [String: Any])?["events"] as? [Any]
        else { return [] }
        var events: [Event] = []
        for row in rows {
            guard let fields = row as? [String: Any],
                  let seq = (fields["seq"] as? NSNumber).flatMap({ Int64(exactly: $0.doubleValue) }),
                  let workout = fields["workout"] as? String,
                  let set = fields["set"] as? String,
                  let type = fields["type"] as? String, ["done", "undo", "start"].contains(type),
                  let atMs = (fields["at_ms"] as? NSNumber).flatMap({ Int64(exactly: $0.doubleValue) })
            else { return [] }
            events.append(Event(seq: seq, workout: workout, set: set, type: type, atMs: atMs))
        }
        return events
    }
}
