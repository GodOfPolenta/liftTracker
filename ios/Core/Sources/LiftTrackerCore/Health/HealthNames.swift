// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// HealthKit's integer constants as the exercise names the other apps send (Health Connect's, in lower case).
public enum HealthNames {
    public static let otherWorkout = "other_workout"

    /// By `HKWorkoutActivityType.rawValue`. What is not here is `other_workout`.
    private static let workouts: [Int: String] = [
        1: "football_american", 3: "football_australian", 4: "badminton", 5: "baseball", 6: "basketball",
        8: "boxing", 9: "rock_climbing", 10: "cricket", 13: "biking", 14: "dancing", 15: "dancing",
        16: "elliptical", 18: "fencing", 20: "strength_training", 21: "golf", 22: "gymnastics", 23: "handball",
        24: "hiking", 25: "ice_hockey", 28: "martial_arts", 31: "paddling", 34: "racquetball", 35: "rowing",
        36: "rugby", 37: "running", 38: "sailing", 39: "skating", 41: "soccer", 42: "softball", 43: "squash",
        44: "stair_climbing", 45: "surfing", 46: "swimming_pool", 47: "table_tennis", 48: "tennis",
        50: "strength_training", 51: "volleyball", 52: "walking", 54: "water_polo", 57: "yoga",
        59: "calisthenics", 60: "skiing", 61: "skiing", 62: "stretching", 63: "high_intensity_interval_training",
        65: "boxing", 66: "pilates", 67: "snowboarding", 68: "stair_climbing", 70: "wheelchair", 71: "wheelchair",
        75: "frisbee_disc", 77: "dancing", 78: "dancing", 84: "scuba_diving",
    ]

    /// `indoor` and `openWater` come from the workout's metadata, nil when it says nothing.
    public static func exerciseTypeName(_ activityType: Int, indoor: Bool? = nil, openWater: Bool? = nil) -> String {
        let name = workouts[activityType] ?? otherWorkout
        switch name {
        case "running" where indoor == true: return "running_treadmill"
        case "biking" where indoor == true: return "biking_stationary"
        case "rowing" where indoor == true: return "rowing_machine"
        case "stair_climbing" where indoor == true: return "stair_climbing_machine"
        case "swimming_pool" where openWater == true: return "swimming_open_water"
        default: return name
        }
    }

    /// By `HKCategoryValueSleepAnalysis.rawValue`; nil for "in bed", which is no sleep stage.
    public static func sleepStageType(_ category: Int) -> SleepStageType? {
        switch category {
        case 0: nil
        case 1: .sleeping
        case 2: .awake
        case 3: .light
        case 4: .deep
        case 5: .rem
        default: .unknown
        }
    }
}
