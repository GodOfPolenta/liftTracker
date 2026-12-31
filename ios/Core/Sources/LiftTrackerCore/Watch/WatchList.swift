// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The exercise of the set after the one to do, when it is another one.
public struct NextExercise: Equatable, Sendable {
    /// "A2" in a superset or circuit; nil for an exercise on its own.
    public var place: String?
    public var name: String

    public init(place: String?, name: String) {
        self.place = place
        self.name = name
    }
}

public enum RowState: Equatable, Sendable {
    case toDo
    case begun
    case done
}

/// One value of a set, as it is to be said.
public enum RunValue: Equatable, Sendable {
    case reps(Int)
    /// Planned reps, ready to show ("8–10").
    case target(String)
    /// The goal of a set held or gone on for a time.
    case seconds(Int)
    /// The goal of a set over a distance, with the unit it is shown in and how many metres that is.
    case distance(metres: Double, label: String?, unitM: Double?)

    var isReps: Bool {
        switch self {
        case .reps, .target: true
        case .seconds, .distance: false
        }
    }
}

/// Sets next to each other with the same load.
public struct ListRun: Equatable, Sendable {
    public var load: Double?
    /// Unit of `load`; nil without one.
    public var unit: String?
    /// Empty when nothing is known: the load is said alone.
    public var values: [RunValue]
    /// Said after the last of the reps; nil after a time or a distance, and without reps.
    public var repsLabel: String?

    public init(load: Double?, unit: String?, values: [RunValue], repsLabel: String?) {
        self.load = load
        self.unit = unit
        self.values = values
        self.repsLabel = repsLabel
    }
}

/// One exercise in the list of the workout.
public struct ListRow: Equatable, Identifiable, Sendable {
    /// Index in the exercises of the workout.
    public var id: Int
    /// "Superset A" above the first row of a group.
    public var heading: String?
    public var place: String?
    public var name: String
    /// File of its icon; nil without one.
    public var icon: String?
    public var state: RowState
    /// Holds the set to do.
    public var current: Bool
    public var setsDone: Int
    public var setsTotal: Int
    /// Of the sets done in a row done or begun, else of all of them; empty when nothing can be said.
    public var runs: [ListRun]
}

/// `docs/watch-protocol.md`, "Next exercise and list of the workout".
public enum WatchList {
    private static let warmupType = "warmup"

    public static func next(_ view: WatchView) -> NextExercise? {
        let sets = view.workout.sets
        guard let current = view.current, let after = sets.dropFirst(current + 1).first(where: { !$0.done }),
              after.ex != sets[current].ex else { return nil }
        let exercise = view.workout.exercises[after.ex]
        return NextExercise(place: exercise.group.map(place), name: exercise.name)
    }

    public static func rows(_ view: WatchView) -> [ListRow] {
        let current = view.currentSet?.ex
        var groupBefore: String?
        var rows: [ListRow] = []
        for (index, exercise) in view.workout.exercises.enumerated() {
            let entries = view.workout.sets.filter { $0.ex == index }
            if entries.isEmpty { continue }
            let group = exercise.group.map(heading)
            rows.append(row(index, exercise, wholeSets(entries), group == groupBefore ? nil : group, index == current))
            groupBefore = group
        }
        return rows
    }

    /// "A2" of "Superset A2".
    public static func place(_ group: String) -> String {
        group.split(separator: " ").last.map(String.init) ?? group
    }

    /// "Superset A" of "Superset A2".
    private static func heading(_ group: String) -> String {
        var text = Substring(group)
        while text.last?.isNumber == true { text.removeLast() }
        return text.trimmingCharacters(in: .whitespaces)
    }

    /// The unit of a load: "kg" of "kg per hand".
    public static func unit(_ loadLabel: String) -> String? {
        loadLabel.split(separator: " ").first.map(String.init)
    }

    /// "rep" of "reps", for a single 1; a label in another language is said as it is.
    public static func singular(_ repsLabel: String) -> String {
        repsLabel.hasPrefix("reps") ? "rep" + repsLabel.dropFirst(4) : repsLabel
    }

    /// A set held on each side is two entries, done when both are.
    private static func wholeSets(_ entries: [SnapshotSet]) -> [SnapshotSet] {
        func whole(_ set: SnapshotSet) -> Substring { set.id.prefix { $0 != ":" } }
        var sets: [SnapshotSet] = []
        for entry in entries {
            if let at = sets.firstIndex(where: { whole($0) == whole(entry) }) {
                sets[at].done = sets[at].done && entry.done
            } else {
                sets.append(entry)
            }
        }
        return sets
    }

    private static func row(_ index: Int, _ exercise: SnapshotExercise, _ all: [SnapshotSet], _ heading: String?,
                            _ current: Bool) -> ListRow {
        let work = all.filter { $0.type != warmupType }
        let sets = work.isEmpty ? all : work
        let done = sets.filter(\.done)
        let state: RowState = done.isEmpty ? .toDo : done.count == sets.count ? .done : .begun
        return ListRow(
            id: index, heading: heading, place: exercise.group.map(place), name: exercise.name, icon: exercise.icon,
            state: state, current: current, setsDone: done.count, setsTotal: sets.count,
            runs: state == .toDo ? planned(exercise, sets) : made(exercise, done)
        )
    }

    private static func unrecorded(_ exercise: SnapshotExercise) -> Bool {
        exercise.timed || exercise.cardio || exercise.noReps
    }

    /// What was done of a time, a distance or without a count is not in the snapshot.
    private static func made(_ exercise: SnapshotExercise, _ sets: [SnapshotSet]) -> [ListRun] {
        if unrecorded(exercise) { return [] }
        return runs(exercise, sets.map { Said(load: load(exercise, $0), value: $0.reps.map(RunValue.reps)) })
    }

    private static func planned(_ exercise: SnapshotExercise, _ sets: [SnapshotSet]) -> [ListRun] {
        let values = sets.map {
            Said(load: load(exercise, $0), value: unrecorded(exercise) ? goal(exercise, $0) : target($0))
        }
        // All alike: said once.
        let alike = values.allSatisfy { $0 == values.first }
        return runs(exercise, alike ? Array(values.prefix(1)) : values)
    }

    private struct Said: Equatable {
        var load: Double?
        var value: RunValue?
    }

    private static func load(_ exercise: SnapshotExercise, _ set: SnapshotSet) -> Double? {
        exercise.weighted ? set.load : nil
    }

    private static func target(_ set: SnapshotSet) -> RunValue? {
        if let target = set.target, !target.isEmpty { return .target(target) }
        return set.reps.map(RunValue.reps)
    }

    private static func goal(_ exercise: SnapshotExercise, _ set: SnapshotSet) -> RunValue? {
        if let seconds = WatchCardio.goalSeconds(set) { return .seconds(seconds) }
        return WatchCardio.goalMetres(set).map {
            .distance(metres: $0, label: exercise.distanceLabel, unitM: exercise.distanceUnitM)
        }
    }

    private static func runs(_ exercise: SnapshotExercise, _ sets: [Said]) -> [ListRun] {
        var grouped: [(load: Double?, values: [RunValue])] = []
        for set in sets {
            if grouped.isEmpty || grouped[grouped.count - 1].load != set.load { grouped.append((set.load, [])) }
            if let value = set.value { grouped[grouped.count - 1].values.append(value) }
        }
        return grouped.filter { $0.load != nil || !$0.values.isEmpty }.map { run in
            ListRun(load: run.load, unit: run.load == nil ? nil : unit(exercise.loadLabel), values: run.values,
                    repsLabel: label(exercise, run.values))
        }
    }

    private static func label(_ exercise: SnapshotExercise, _ values: [RunValue]) -> String? {
        if exercise.repsLabel.isEmpty || !values.contains(where: \.isReps) { return nil }
        let one = values == [.reps(1)] || values == [.target("1")]
        return one ? singular(exercise.repsLabel) : exercise.repsLabel
    }
}

/// The list of the workout while it is open.
public struct ListOpening: Equatable, Sendable {
    public var workoutId: String
    /// End of the rest running while it is open; nil without one.
    public var restEndMs: Int64?

    /// With every set done the rest is not shown, so it does not close it either.
    public init(_ view: WatchView, nowMs: Int64) {
        workoutId = view.workout.id
        restEndMs = view.current == nil ? nil : view.restEndMs.flatMap { $0 > nowMs ? $0 : nil }
    }

    /// As it goes on at `nowMs`, or nil when it closes by itself.
    public func at(_ view: WatchView?, dimmed: Bool, nowMs: Int64) -> ListOpening? {
        guard let view, !dimmed, view.workout.id == workoutId, restEndMs.map({ nowMs < $0 }) ?? true else { return nil }
        return ListOpening(view, nowMs: nowMs)
    }
}

extension WatchList {
    /// Kept on one line with what follows: a number and its unit, the last value and its label.
    public static let joined = "\u{00A0}"
    /// A line does not break at the dash of a range either.
    private static let glue = "\u{2060}"

    /// "60 kg × 8, 8 reps", each load on a line of its own, numbers with the decimal mark of `locale`.
    public static func text(_ runs: [ListRun], locale: Locale = .current) -> String {
        runs.map { run in
            let values = valuesText(run, locale)
            let load = run.load.map { [number($0, locale), run.unit].compactMap { $0 }.joined(separator: joined) }
            let whole = [load, values.isEmpty ? nil : values].compactMap { $0 }.joined(separator: "\(joined)×\(joined)")
            let label = run.repsLabel?.replacingOccurrences(of: " ", with: joined)
            return [whole.isEmpty ? nil : whole, label].compactMap { $0 }.joined(separator: joined)
        }.joined(separator: "\n")
    }

    /// The same with the count and each load on lines of their own, for a narrow place.
    public static func apart(_ text: String) -> String {
        text.replacingOccurrences(of: "\(joined)· ", with: "\n").replacingOccurrences(of: ": ", with: ":\n")
    }

    /// Without a label after them the last value goes with the one before, so that it is not left alone.
    private static func valuesText(_ run: ListRun, _ locale: Locale) -> String {
        let values = run.values.map { valueText($0, locale) }
        guard values.count > 1, run.repsLabel == nil, let last = values.last else { return values.joined(separator: ", ") }
        return values.dropLast().joined(separator: ", ") + ",\(joined)\(last)"
    }

    private static func valueText(_ value: RunValue, _ locale: Locale) -> String {
        switch value {
        case .reps(let reps): return String(reps)
        case .target(let text): return text.replacingOccurrences(of: "–", with: "–\(glue)")
        case .seconds(let seconds): return "\(seconds / 60):" + (seconds % 60 < 10 ? "0" : "") + "\(seconds % 60)"
        case .distance(let metres, let label, let unitM):
            let unit = unitM.flatMap { $0 > 0 ? $0 : nil } ?? 1_000
            return number(metres / unit, locale) + joined + (label ?? "km")
        }
    }

    private static func number(_ value: Double, _ locale: Locale) -> String {
        value.formatted(.number.grouping(.never).precision(.fractionLength(0...2))
            .rounded(rule: .toNearestOrAwayFromZero).locale(locale))
    }
}
