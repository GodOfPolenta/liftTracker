// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

public enum WatchEventType: String, Hashable, Sendable {
    case done
    case undo
    /// The time of a timed set starts; `at_ms` is that moment.
    case start
}

public struct WatchEvent: Hashable, Sendable {
    public var seq: Int64
    public var workout: String
    public var set: String
    public var type: WatchEventType
    public var atMs: Int64
    /// Of a `done` only.
    public var load: Double?
    public var reps: Int?
    /// Of the `done` of a timed set: the whole seconds held.
    public var durationS: Int?

    public init(seq: Int64, workout: String, set: String, type: WatchEventType, atMs: Int64,
                load: Double? = nil, reps: Int? = nil, durationS: Int? = nil) {
        self.seq = seq
        self.workout = workout
        self.set = set
        self.type = type
        self.atMs = atMs
        self.load = load
        self.reps = reps
        self.durationS = durationS
    }
}

/// The events not yet acknowledged, oldest first, and the number of the next one. Both are stored before an
/// event is sent.
public struct EventQueue: Equatable, Sendable {
    public var nextSeq: Int64
    public var events: [WatchEvent]

    public init(nextSeq: Int64 = 1, events: [WatchEvent] = []) {
        self.nextSeq = nextSeq
        self.events = events
    }

    public func done(workout: String, set: String, load: Double?, reps: Int?, atMs: Int64,
                     durationS: Int? = nil) -> EventQueue {
        adding(WatchEvent(seq: nextSeq, workout: workout, set: set, type: .done, atMs: atMs,
                          load: load, reps: reps, durationS: durationS))
    }

    /// `atMs` is when the time starts, which can be after now.
    public func start(workout: String, set: String, atMs: Int64) -> EventQueue {
        adding(WatchEvent(seq: nextSeq, workout: workout, set: set, type: .start, atMs: atMs))
    }

    public func undo(workout: String, set: String, atMs: Int64) -> EventQueue {
        adding(WatchEvent(seq: nextSeq, workout: workout, set: set, type: .undo, atMs: atMs))
    }

    /// Drops the events up to `seq`, as the snapshot's `acks` says; nil keeps everything.
    public func acknowledge(_ seq: Int64?) -> EventQueue {
        guard let seq, seq < Int64.max else { return self }
        // Never reuse a number the web app has already seen: it would skip the event.
        return EventQueue(nextSeq: max(nextSeq, seq + 1), events: events.filter { $0.seq > seq })
    }

    /// The events message of `docs/watch-protocol.md`.
    public func message(watch: String) -> String {
        let list = events.map { e -> WatchJSON in
            var fields: [(String, WatchJSON)] = [
                ("seq", .int(e.seq)),
                ("workout", .string(e.workout)),
                ("set", .string(e.set)),
                ("type", .string(e.type.rawValue)),
            ]
            if e.type == .done {
                fields.append(("load", e.load.map(WatchJSON.plain) ?? .null))
                fields.append(("reps", e.reps.map { .int(Int64($0)) } ?? .null))
                if let durationS = e.durationS { fields.append(("duration_s", .int(Int64(durationS)))) }
            }
            fields.append(("at_ms", .int(e.atMs)))
            return .object(fields)
        }
        return WatchJSON.object([
            ("schema", .string(WatchProtocol.eventsSchema)),
            ("watch", .string(watch)),
            ("events", .array(list)),
        ]).text
    }

    private func adding(_ event: WatchEvent) -> EventQueue {
        EventQueue(nextSeq: nextSeq + 1, events: events + [event])
    }

    /// Reads the events of a message; nil when it is malformed. `pushes` are checked and left out.
    public static func parseEvents(_ json: String) -> [WatchEvent]? {
        guard let value = WatchJSON.parse(json) else { return nil }
        return try? value.fields().required("events").items().map { try event($0.fields()) }
    }

    private static func event(_ o: [String: WatchJSON]) throws -> WatchEvent {
        guard let type = WatchEventType(rawValue: try o.requiredText("type")) else {
            throw WatchFormatError(field: "type")
        }
        try checkPushes(o)
        return WatchEvent(
            seq: try o.requiredLong("seq"),
            workout: try o.requiredText("workout"),
            set: try o.requiredText("set"),
            type: type,
            atMs: try o.requiredLong("at_ms"),
            load: try o.number("load"),
            reps: try o.int("reps"),
            durationS: try o.int("duration_s")
        )
    }

    private static func checkPushes(_ o: [String: WatchJSON]) throws {
        for push in try o.value("pushes")?.items() ?? [] {
            let row = try push.items()
            guard row.count == 3, row[0].longValue != nil, row[1].doubleValue != nil, row[2].doubleValue != nil
            else { throw WatchFormatError(field: "pushes") }
        }
    }
}
