// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

public enum WatchEventType: String, Hashable, Sendable {
    case done
    case undo
    /// The time of a timed set starts; `at_ms` is that moment.
    case start
    /// A prepared workout is started on the watch.
    case begin
    /// The workout is finished on the watch.
    case end
}

/// One rep measured by the watch (`docs/push-speed.md`): when the push started (Unix time), how long and how far
/// it went.
public struct WatchPush: Hashable, Sendable {
    public var startMs: Int64
    public var durationS: Double
    public var strokeM: Double

    public init(startMs: Int64, durationS: Double, strokeM: Double) {
        self.startMs = startMs
        self.durationS = durationS
        self.strokeM = strokeM
    }

    /// `[start ms, duration s, stroke m]`, to 10 ms and 1 mm.
    var json: WatchJSON {
        .array([.int(startMs), .plain((durationS * 100).rounded(.toNearestOrEven) / 100),
                .plain((strokeM * 1_000).rounded(.toNearestOrEven) / 1_000)])
    }

    static func read(_ value: WatchJSON) throws -> WatchPush {
        let row = try value.items()
        guard row.count == 3, let start = row[0].longValue, let duration = row[1].doubleValue,
              let stroke = row[2].doubleValue else { throw WatchFormatError(field: "pushes") }
        return WatchPush(startMs: start, durationS: duration, strokeM: stroke)
    }
}

public struct WatchEvent: Hashable, Sendable {
    public var seq: Int64
    public var workout: String
    /// Nil for `begin` and `end`, which are of the whole workout.
    public var set: String?
    public var type: WatchEventType
    public var atMs: Int64
    /// Of a `done` only.
    public var load: Double?
    public var reps: Int?
    /// The pushes measured, per rep; empty when the set was not measured.
    public var pushes: [WatchPush]
    /// Of the `done` of a timed set: the whole seconds held.
    public var durationS: Int?
    /// Of a `begin`: the id of the prepared workout that was copied.
    public var from: String?
    /// Of a `begin`: the new ids of the sets, in the order of the prepared ones.
    public var sets: [String]

    public init(seq: Int64, workout: String, set: String?, type: WatchEventType, atMs: Int64,
                load: Double? = nil, reps: Int? = nil, pushes: [WatchPush] = [], durationS: Int? = nil,
                from: String? = nil, sets: [String] = []) {
        self.seq = seq
        self.workout = workout
        self.set = set
        self.type = type
        self.atMs = atMs
        self.load = load
        self.reps = reps
        self.pushes = pushes
        self.durationS = durationS
        self.from = from
        self.sets = sets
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
                     pushes: [WatchPush] = [], durationS: Int? = nil) -> EventQueue {
        adding(WatchEvent(seq: nextSeq, workout: workout, set: set, type: .done, atMs: atMs,
                          load: load, reps: reps, pushes: pushes, durationS: durationS))
    }

    /// `atMs` is when the time starts, which can be after now.
    public func start(workout: String, set: String, atMs: Int64) -> EventQueue {
        adding(WatchEvent(seq: nextSeq, workout: workout, set: set, type: .start, atMs: atMs))
    }

    public func undo(workout: String, set: String, atMs: Int64) -> EventQueue {
        adding(WatchEvent(seq: nextSeq, workout: workout, set: set, type: .undo, atMs: atMs))
    }

    /// The copy `workout` of the prepared workout `from` is started, with `sets` as the ids of its sets.
    public func begin(workout: String, from: String, sets: [String], atMs: Int64) -> EventQueue {
        adding(WatchEvent(seq: nextSeq, workout: workout, set: nil, type: .begin, atMs: atMs, from: from, sets: sets))
    }

    public func end(workout: String, atMs: Int64) -> EventQueue {
        adding(WatchEvent(seq: nextSeq, workout: workout, set: nil, type: .end, atMs: atMs))
    }

    /// Drops the events up to `seq`, as the snapshot's `acks` says; nil keeps everything.
    public func acknowledge(_ seq: Int64?) -> EventQueue {
        guard let seq, seq < Int64.max else { return self }
        // Never reuse a number the web app has already seen: it would skip the event.
        return EventQueue(nextSeq: max(nextSeq, seq + 1), events: events.filter { $0.seq > seq })
    }

    /// The events message of `docs/watch-protocol.md`; `routinesMadeMs` is that of the routines the watch holds.
    public func message(watch: String, routinesMadeMs: Int64? = nil) -> String {
        let list = events.map { e -> WatchJSON in
            var fields: [(String, WatchJSON)] = [
                ("seq", .int(e.seq)),
                ("workout", .string(e.workout)),
            ]
            if let set = e.set { fields.append(("set", .string(set))) }
            fields.append(("type", .string(e.type.rawValue)))
            if e.type == .done {
                fields.append(("load", e.load.map(WatchJSON.plain) ?? .null))
                fields.append(("reps", e.reps.map { .int(Int64($0)) } ?? .null))
                if !e.pushes.isEmpty { fields.append(("pushes", .array(e.pushes.map(\.json)))) }
                if let durationS = e.durationS { fields.append(("duration_s", .int(Int64(durationS)))) }
            }
            if let from = e.from { fields.append(("from", .string(from))) }
            if e.type == .begin { fields.append(("sets", .array(e.sets.map(WatchJSON.string)))) }
            fields.append(("at_ms", .int(e.atMs)))
            return .object(fields)
        }
        var message: [(String, WatchJSON)] = [
            ("schema", .string(WatchProtocol.eventsSchema)),
            ("watch", .string(watch)),
        ]
        if let routinesMadeMs { message.append(("routines", .int(routinesMadeMs))) }
        message.append(("events", .array(list)))
        return WatchJSON.object(message).text
    }

    private func adding(_ event: WatchEvent) -> EventQueue {
        EventQueue(nextSeq: nextSeq + 1, events: events + [event])
    }

    /// Reads the events of a message; nil when it is malformed.
    public static func parseEvents(_ json: String) -> [WatchEvent]? {
        guard let value = WatchJSON.parse(json) else { return nil }
        return try? value.fields().required("events").items().map { try event($0.fields()) }
    }

    private static func event(_ o: [String: WatchJSON]) throws -> WatchEvent {
        guard let type = WatchEventType(rawValue: try o.requiredText("type")) else {
            throw WatchFormatError(field: "type")
        }
        let begins = type == .begin
        let sets = try begins ? o.required("sets").items().map { item -> String in
            guard case let .string(id) = item else { throw WatchFormatError(field: "sets") }
            return id
        } : []
        return WatchEvent(
            seq: try o.requiredLong("seq"),
            workout: try o.requiredText("workout"),
            set: begins || type == .end ? nil : try o.requiredText("set"),
            type: type,
            atMs: try o.requiredLong("at_ms"),
            load: try o.number("load"),
            reps: try o.int("reps"),
            pushes: try o.value("pushes")?.items().map(WatchPush.read) ?? [],
            durationS: try o.int("duration_s"),
            from: begins ? try o.requiredText("from") : nil,
            sets: sets
        )
    }
}
