// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// JSON form of a record, as in docs/api.md, "Health data".
public enum HealthJson {
    public static func record(_ record: HealthRecord) -> String {
        var fields: [(String, OrderedJson)] = [
            ("id", .string(record.id)),
            ("type", .string(record.type.wire)),
            ("start_at", .string(record.startAt.iso)),
        ]
        if let end = record.endAt { fields.append(("end_at", .string(end.iso))) }
        if let source = record.source { fields.append(("source", .string(source))) }
        fields.append(("data", .object(data(record.type, record.data))))
        return OrderedJson.object(fields).text
    }

    private static func data(_ type: HealthType, _ data: HealthData) -> [(String, OrderedJson)] {
        switch data {
        case .value(let value):
            return [(type.valueKey ?? "value", .double(value))]
        case .count(let value):
            return [(type.valueKey ?? "value", .int(Int64(value)))]
        case .heartRate(let samples):
            return [("samples", .array(samples.map {
                .object([("at", .string($0.at.iso)), ("bpm", .int(Int64($0.bpm)))])
            }))]
        case .sleep(let stages):
            return [("stages", .array(stages.map {
                .object([
                    ("stage", .string($0.stage.wire)),
                    ("start_at", .string($0.startAt.iso)),
                    ("end_at", .string($0.endAt.iso)),
                ])
            }))]
        case .exercise(let exercise):
            func number(_ value: Double?) -> OrderedJson { value.map(OrderedJson.double) ?? .null }
            return [
                ("exercise_type", .string(exercise.exerciseType)),
                ("title", exercise.title.map(OrderedJson.string) ?? .null),
                ("distance_m", number(exercise.distanceM)),
                ("active_kcal", number(exercise.activeKcal)),
                ("total_kcal", number(exercise.totalKcal)),
                ("elevation_gain_m", number(exercise.elevationGainM)),
                ("max_speed_mps", number(exercise.maxSpeedMps)),
                ("steps", exercise.steps.map { .int(Int64($0)) } ?? .null),
            ]
        }
    }
}
