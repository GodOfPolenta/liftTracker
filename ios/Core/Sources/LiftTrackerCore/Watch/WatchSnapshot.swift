// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A snapshot of `docs/watch-protocol.md`. Unknown keys are ignored.
public struct WatchSnapshot: Equatable, Sendable {
    /// Per watch id, the last event applied by the web app.
    public var acks: [String: Int64]
    public var workout: SnapshotWorkout?
    /// Per watch id, the time (Unix time, s) of the last heart rate sample stored.
    public var heartAcks: [String: Int64]

    public init(acks: [String: Int64], workout: SnapshotWorkout?, heartAcks: [String: Int64] = [:]) {
        self.acks = acks
        self.workout = workout
        self.heartAcks = heartAcks
    }

    /// Nil when `json` is malformed or has another major version.
    public static func parse(_ json: String) -> WatchSnapshot? {
        guard let value = WatchJSON.parse(json) else { return nil }
        return try? read(value.fields())
    }

    private static func read(_ root: [String: WatchJSON]) throws -> WatchSnapshot {
        guard let schema = try root.text("schema"), major(schema) == major(WatchProtocol.snapshotSchema) else {
            throw WatchFormatError(field: "schema")
        }
        guard root["workout"] != nil else { throw WatchFormatError(field: "workout") }
        return WatchSnapshot(
            acks: try numbers(root, "acks"),
            workout: try root.value("workout").map { try SnapshotWorkout.read($0.fields()) },
            heartAcks: try numbers(root, "heart_acks")
        )
    }

    private static func numbers(_ root: [String: WatchJSON], _ key: String) throws -> [String: Int64] {
        guard let value = root.value(key) else { return [:] }
        return try value.fields().mapValues {
            guard let number = $0.longValue else { throw WatchFormatError(field: key) }
            return number
        }
    }

    /// `name/1` and `name/1.2` are both `name/1`.
    static func major(_ schema: String) -> [Substring] {
        let parts = schema.split(separator: "/", maxSplits: 1, omittingEmptySubsequences: false)
        let version = parts.count > 1 ? parts[1].prefix { $0 != "." } : ""
        return [parts[0], version]
    }
}

public struct SnapshotWorkout: Equatable, Sendable {
    public var id: String
    public var name: String
    public var restEndMs: Int64?
    public var loads: [[Double]]
    public var exercises: [SnapshotExercise]
    public var sets: [SnapshotSet]
    /// When the workout began, moved forward by its pauses.
    public var startedMs: Int64?
    /// The web app knows the event `end`, so the watch may offer to finish.
    public var canEnd: Bool
    /// Id of the watch it was started on; nil for one started on the phone.
    public var begunOn: String?

    public init(id: String, name: String, restEndMs: Int64?, loads: [[Double]],
                exercises: [SnapshotExercise], sets: [SnapshotSet], startedMs: Int64? = nil,
                canEnd: Bool = false, begunOn: String? = nil) {
        self.id = id
        self.name = name
        self.restEndMs = restEndMs
        self.loads = loads
        self.exercises = exercises
        self.sets = sets
        self.startedMs = startedMs
        self.canEnd = canEnd
        self.begunOn = begunOn
    }

    static func read(_ o: [String: WatchJSON]) throws -> SnapshotWorkout {
        let exercises = try o.required("exercises").items().map { try SnapshotExercise.read($0.fields()) }
        let sets = try o.required("sets").items().map { try SnapshotSet.read($0.fields()) }
        guard sets.allSatisfy({ exercises.indices.contains($0.ex) }) else { throw WatchFormatError(field: "ex") }
        let loads = try o.value("loads")?.items().map { try $0.items().compactMap(\.doubleValue) }
        return SnapshotWorkout(
            id: try o.requiredText("id"),
            name: try o.text("name") ?? "",
            restEndMs: try o.whole("rest_end_ms"),
            loads: loads ?? [],
            exercises: exercises,
            sets: sets,
            startedMs: try o.whole("started_ms"),
            canEnd: try o.flag("can_end") ?? false,
            begunOn: try o.text("begun_on")
        )
    }
}

public struct SnapshotExercise: Equatable, Sendable {
    public var name: String
    public var weighted: Bool
    public var loadLabel: String
    public var repsLabel: String
    /// Index into `SnapshotWorkout.loads`, or nil when unknown.
    public var loads: Int?
    /// The snapshot says the exercise has no reps (`count: false`); not set when `count` is absent.
    public var noReps: Bool
    /// The watch measures the pushes of its sets (`docs/push-speed.md`).
    public var speed: Bool
    /// Superset or circuit and the place in it, ready to show; nil for an exercise on its own.
    public var group: String?
    /// Its sets are held for a time: the watch starts and stops them.
    public var timed: Bool
    /// Walking, running, a machine: the watch shows the heart rate large and starts and stops the time.
    public var cardio: Bool
    /// Of a cardio exercise: the unit a distance is shown in, ready to show, and how many metres it is.
    public var distanceLabel: String?
    public var distanceUnitM: Double?
    /// File of its icon in `web/public/exercise-icons/`, without the extension; nil without one.
    public var icon: String?

    public init(name: String, weighted: Bool, loadLabel: String, repsLabel: String, loads: Int?,
                noReps: Bool = false, speed: Bool = false, group: String? = nil, timed: Bool = false,
                cardio: Bool = false, distanceLabel: String? = nil, distanceUnitM: Double? = nil, icon: String? = nil) {
        self.name = name
        self.weighted = weighted
        self.loadLabel = loadLabel
        self.repsLabel = repsLabel
        self.loads = loads
        self.noReps = noReps
        self.speed = speed
        self.group = group
        self.timed = timed
        self.cardio = cardio
        self.distanceLabel = distanceLabel
        self.distanceUnitM = distanceUnitM
        self.icon = icon
    }

    static func read(_ o: [String: WatchJSON]) throws -> SnapshotExercise {
        SnapshotExercise(
            name: try o.requiredText("name"),
            weighted: try o.flag("weighted") ?? true,
            loadLabel: try o.text("load_label") ?? "",
            repsLabel: try o.text("reps_label") ?? "",
            loads: try o.int("loads"),
            noReps: try o.flag("count") == false,
            speed: try o.flag("speed") ?? false,
            group: try o.text("group"),
            timed: try o.flag("timed") ?? false,
            cardio: try o.flag("cardio") ?? false,
            distanceLabel: try o.text("distance_label"),
            distanceUnitM: try o.number("distance_unit_m"),
            icon: try o.text("icon").flatMap(iconFile)
        )
    }

    /// Only a name, or a folder and a name: it becomes the path of a file.
    private static func iconFile(_ text: String) -> String? {
        let parts = text.split(separator: "/", omittingEmptySubsequences: false)
        let allowed = parts.allSatisfy { part in
            !part.isEmpty && part.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") }
        }
        return allowed && parts.count <= 2 ? text : nil
    }
}

public struct SnapshotSet: Equatable, Sendable {
    public var id: String
    public var ex: Int
    public var label: String
    public var type: String
    public var target: String?
    public var load: Double?
    public var reps: Int?
    public var restS: Int
    public var done: Bool
    /// The planned reps are a range (`reps_follow`): the confirmed ones carry to the later sets.
    public var repsFollow: Bool
    /// Seconds to hold or to go on for, of a timed or cardio set with a goal.
    public var goalS: Int?
    /// When the time of a timed or cardio set starts or started (Unix time, ms); nil when it is not running.
    public var startedMs: Int64?
    /// A machine session is being recorded for this set: confirming it would end it.
    public var recording: Bool
    /// Metres to cover, of a cardio set with a distance goal.
    public var goalM: Double?
    /// Metres covered so far, known only while a machine is recorded for the set.
    public var distanceM: Double?

    public init(id: String, ex: Int, label: String, type: String, target: String?, load: Double?, reps: Int?,
                restS: Int, done: Bool, repsFollow: Bool = false, goalS: Int? = nil, startedMs: Int64? = nil,
                recording: Bool = false, goalM: Double? = nil, distanceM: Double? = nil) {
        self.id = id
        self.ex = ex
        self.label = label
        self.type = type
        self.target = target
        self.load = load
        self.reps = reps
        self.restS = restS
        self.done = done
        self.repsFollow = repsFollow
        self.goalS = goalS
        self.startedMs = startedMs
        self.recording = recording
        self.goalM = goalM
        self.distanceM = distanceM
    }

    static func read(_ o: [String: WatchJSON]) throws -> SnapshotSet {
        guard let ex = try o.int("ex") else { throw WatchFormatError(field: "ex") }
        return SnapshotSet(
            id: try o.requiredText("id"),
            ex: ex,
            label: try o.text("label") ?? "",
            type: try o.text("type") ?? "normal",
            target: try o.text("target"),
            load: try o.number("load"),
            reps: try o.int("reps"),
            restS: try o.int("rest_s") ?? 0,
            done: try o.flag("done") ?? false,
            repsFollow: try o.flag("reps_follow") ?? false,
            goalS: try o.int("goal_s"),
            startedMs: try o.whole("started_ms"),
            recording: try o.flag("recording") ?? false,
            goalM: try o.number("goal_m"),
            distanceM: try o.number("distance_m")
        )
    }
}
