// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// How a HealthKit quantity type becomes a record.
public struct HealthKitQuantity: Sendable {
    /// `HKQuantityTypeIdentifier…`.
    public let identifier: String
    public let type: HealthType
    /// For `HKUnit(from:)`; the app converts the quantity to it and passes the number.
    public let unit: String
    /// From that unit to the one of the record.
    public let scale: Double
}

/// What the app reads from HealthKit, as strings, so that the rules need no Apple framework.
///
/// Left out on purpose: heart rate variability, because HealthKit has SDNN and the server only knows RMSSD;
/// total energy, bone mass and body water, which HealthKit does not have as one value.
public enum HealthKitMapping {
    public static let sleepIdentifier = "HKCategoryTypeIdentifierSleepAnalysis"
    public static let workoutIdentifier = "HKWorkoutTypeIdentifier"

    public static let quantities: [HealthKitQuantity] = [
        quantity("BodyMass", .bodyMass, "kg"),
        quantity("LeanBodyMass", .leanMass, "kg"),
        // HealthKit gives a fraction of 1.
        quantity("BodyFatPercentage", .bodyFat, "%", scale: 100),
        quantity("Height", .height, "m"),
        quantity("HeartRate", .heartRate, "count/min"),
        quantity("RestingHeartRate", .restingHeartRate, "count/min"),
        quantity("VO2Max", .vo2Max, "ml/kg*min"),
        quantity("StepCount", .steps, "count"),
        quantity("ActiveEnergyBurned", .activeEnergy, "kcal"),
    ]

    /// Every type to ask for and to follow.
    public static var identifiers: [String] {
        quantities.map(\.identifier) + [sleepIdentifier, workoutIdentifier]
    }

    public static func quantity(for identifier: String) -> HealthKitQuantity? {
        quantities.first { $0.identifier == identifier }
    }

    private static func quantity(
        _ name: String,
        _ type: HealthType,
        _ unit: String,
        scale: Double = 1
    ) -> HealthKitQuantity {
        HealthKitQuantity(identifier: "HKQuantityTypeIdentifier" + name, type: type, unit: unit, scale: scale)
    }

    /// The record of a quantity or workout sample; nil when it cannot be one. Sleep is put together by
    /// `SleepSessions`.
    public static func record(_ identifier: String, _ sample: HealthSample) -> HealthRecord? {
        let start = HealthInstant(sample.start, offsetSeconds: sample.utcOffsetSeconds)
        let end = HealthInstant(sample.end, offsetSeconds: sample.utcOffsetSeconds)
        func record(_ type: HealthType, _ end: HealthInstant?, _ data: HealthData) -> HealthRecord {
            HealthRecord(
                id: sample.id, type: type, startAt: start, endAt: end, source: sample.source, data: data)
        }
        switch sample.value {
        case .workout(let workout) where identifier == workoutIdentifier:
            return record(.exercise, end, .exercise(exercise(workout)))
        case .quantity(let raw):
            guard let mapping = quantity(for: identifier) else { return nil }
            let value = raw * mapping.scale
            switch mapping.type {
            case .heartRate:
                guard let bpm = whole(value) else { return nil }
                return record(.heartRate, end, .heartRate([HeartRateSample(at: start, bpm: bpm)]))
            case .restingHeartRate:
                return whole(value).map { record(mapping.type, nil, .count($0)) }
            case .steps:
                return whole(value).map { record(mapping.type, end, .count($0)) }
            case .activeEnergy, .totalEnergy:
                return record(mapping.type, end, .value(value))
            default:
                return record(mapping.type, nil, .value(value))
            }
        default:
            return nil
        }
    }

    private static func exercise(_ workout: HealthWorkoutValues) -> ExerciseData {
        ExerciseData(
            exerciseType: HealthNames.exerciseTypeName(
                workout.activityType, indoor: workout.indoor, openWater: workout.openWater),
            title: workout.title,
            distanceM: workout.distanceM,
            activeKcal: workout.activeKcal,
            totalKcal: workout.totalKcal,
            elevationGainM: workout.elevationGainM,
            maxSpeedMps: workout.maxSpeedMps,
            steps: workout.steps
        )
    }

    private static func whole(_ value: Double) -> Int? {
        value.isFinite && abs(value) < 1e12 ? Int(value.rounded()) : nil
    }
}
