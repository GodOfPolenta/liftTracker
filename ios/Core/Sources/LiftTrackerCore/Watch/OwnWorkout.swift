// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A workout started on the watch: a copy of a prepared one with new ids.
public struct BegunWorkout: Equatable, Sendable {
    public var workout: SnapshotWorkout
    /// The new ids of the sets, in the order of the prepared ones.
    public var setIds: [String]
    /// The copy as a snapshot, to store; read back with `WatchSnapshot.parse`.
    public var snapshot: String
}

/// `docs/watch-protocol.md`, "Starting on the watch".
public enum OwnWorkout {
    /// The copy of `routine` started at `atMs` on the watch `watch`.
    public static func copy(_ routine: PreparedRoutine, watch: String, atMs: Int64,
                            newId: (() -> String)? = nil) -> BegunWorkout? {
        guard case var .object(fields) = WatchJSON.parse(routine.json) else { return nil }
        let make = newId ?? { UuidV7.generate(nowMs: atMs) }
        let id = make()
        // Entries of one set differ only after the colon: they stay together under one new id.
        var news: [Substring: String] = [:]
        let setIds = routine.workout.sets.map { set -> String in
            let whole = set.id.prefix { $0 != ":" }
            let new = news[whole] ?? make()
            news[whole] = new
            return new + set.id.dropFirst(whole.count)
        }
        func put(_ key: String, _ value: WatchJSON, in fields: inout [(String, WatchJSON)]) {
            fields.removeAll { $0.0 == key }
            fields.append((key, value))
        }
        guard let items = try? WatchJSON.object(fields).fields().required("sets").items() else { return nil }
        let sets = zip(items, setIds).map { item, id -> WatchJSON in
            guard case var .object(set) = item else { return item }
            put("id", .string(id), in: &set)
            put("done", .bool(false), in: &set)
            return .object(set)
        }
        put("id", .string(id), in: &fields)
        put("sets", .array(sets), in: &fields)
        put("rest_end_ms", .null, in: &fields)
        put("started_ms", .int(atMs), in: &fields)
        put("can_end", .bool(true), in: &fields)
        put("begun_on", .string(watch), in: &fields)
        let snapshot = WatchJSON.object([
            ("schema", .string(WatchProtocol.snapshotSchema)), ("workout", .object(fields)),
        ]).text
        return WatchSnapshot.parse(snapshot)?.workout.map { BegunWorkout(workout: $0, setIds: setIds, snapshot: snapshot) }
    }
}

/// Which workout the watch shows: its own copy, or that of the last snapshot.
public enum WatchShown {
    /// Whether the `begin` of `own` is still to be acknowledged: until then the copy is shown, after it it is of no use.
    public static func ownPending(_ own: SnapshotWorkout, snapshot: WatchSnapshot?, queue: EventQueue, watch: String) -> Bool {
        pendingBegins(snapshot, queue, watch).contains { $0.workout == own.id }
    }

    /// What is shown, or nil without a workout. While a `begin` is not acknowledged the workout of a snapshot is not
    /// shown: the one started here is later. A workout with an `end` in the queue is not shown.
    public static func view(snapshot: WatchSnapshot?, own: SnapshotWorkout?, queue: EventQueue, watch: String) -> WatchView? {
        let begins = pendingBegins(snapshot, queue, watch)
        let mine = !begins.isEmpty
        let workout = mine ? own.flatMap { w in begins.contains { $0.workout == w.id } ? w : nil } : snapshot?.workout
        guard let workout, !queue.events.contains(where: { $0.type == .end && $0.workout == workout.id }) else { return nil }
        let shown = WatchSnapshot(acks: snapshot?.acks ?? [:], workout: workout)
        var view = WatchWorkout.view(snapshot: shown, queue: queue, watch: watch)
        view?.own = mine
        return view
    }

    private static func pendingBegins(_ snapshot: WatchSnapshot?, _ queue: EventQueue, _ watch: String) -> [WatchEvent] {
        let ack = snapshot?.acks[watch] ?? 0
        return queue.events.filter { $0.type == .begin && $0.seq > ack }
    }
}
