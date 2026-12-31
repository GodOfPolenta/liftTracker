// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A routine as the workout it would be if it started now; `json` is that workout as received, to be copied.
public struct PreparedRoutine: Equatable, Sendable {
    public var workout: SnapshotWorkout
    /// A line on its length, ready to show.
    public var about: String
    var json: String
}

/// A routine as proposed on one day, with the line on why.
public struct RoutineChoice: Equatable, Sendable {
    public var routine: PreparedRoutine
    public var line: String?
}

/// The routines of `docs/watch-protocol.md`, "Routines on the watch".
public struct WatchRoutines: Equatable, Sendable {
    /// One entry of `days`: index into `routines` and the line on why.
    struct Day: Equatable, Sendable {
        var index: Int
        var line: String?
    }

    public var madeMs: Int64
    public var routines: [PreparedRoutine]
    /// Local date (yyyy-MM-dd) to the order of that day.
    var days: [String: [Day]]

    public func find(_ id: String) -> PreparedRoutine? { routines.first { $0.workout.id == id } }

    /// The routines in the order to propose on `date` (yyyy-MM-dd). Before the first day of the list its order holds;
    /// after the last the order of the last, without the lines. Routines the day does not name come after, without a
    /// line; those in `begun` (ids of prepared workouts) go to the end, without a line.
    public func forDay(_ date: String, begun: Set<String>) -> [RoutineChoice] {
        let dates = days.keys.sorted()
        var order: [Day] = []
        if let exact = days[date] {
            order = exact
        } else if let first = dates.first, date < first {
            order = days[first] ?? []
        } else if let last = dates.last(where: { $0 < date }) {
            order = (days[last] ?? []).map { Day(index: $0.index, line: nil) }
        }
        var seen: Set<Int> = []
        let named = order.filter { routines.indices.contains($0.index) && seen.insert($0.index).inserted }
        let rest = routines.indices.filter { !seen.contains($0) }.map { Day(index: $0, line: nil) }
        let all = (named + rest).map { RoutineChoice(routine: routines[$0.index], line: $0.line) }
        let again = all.filter { begun.contains($0.routine.workout.id) }
        return all.filter { !begun.contains($0.routine.workout.id) } + again.map { RoutineChoice(routine: $0.routine, line: nil) }
    }

    /// Nil when `json` is malformed or has another schema.
    public static func parse(_ json: String) -> WatchRoutines? {
        guard let value = WatchJSON.parse(json) else { return nil }
        return try? read(value.fields())
    }

    private static func read(_ root: [String: WatchJSON]) throws -> WatchRoutines {
        guard let schema = try root.text("schema"),
              WatchSnapshot.major(schema) == WatchSnapshot.major(WatchProtocol.routinesSchema) else {
            throw WatchFormatError(field: "schema")
        }
        return WatchRoutines(
            madeMs: try root.requiredLong("made_ms"),
            routines: try root.required("routines").items().map { item in
                let o = try item.fields()
                let workout = try o.required("workout")
                return PreparedRoutine(workout: try SnapshotWorkout.read(workout.fields()), about: try o.text("about") ?? "",
                                       json: workout.text)
            },
            days: try root.value("days")?.fields().mapValues { try $0.items().map(day) } ?? [:]
        )
    }

    private static func day(_ item: WatchJSON) throws -> Day {
        let row = try item.items()
        guard let index = row.first?.longValue else { throw WatchFormatError(field: "days") }
        var line: String?
        if row.count > 1, case let .string(text) = row[1] { line = text }
        return Day(index: Int(clamping: index), line: line)
    }
}

/// Of `begun` (id of a prepared workout to when it was started) those started after the list made at `madeMs`: the
/// older ones the list already knows about.
func begunSince(_ begun: [String: Int64], madeMs: Int64) -> [String: Int64] { begun.filter { $0.value > madeMs } }
