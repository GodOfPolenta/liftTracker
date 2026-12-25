// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Record types of docs/data-model.md, "Health records".
public enum HealthType: String, CaseIterable, Sendable {
    case bodyMass = "body_mass"
    case leanMass = "lean_mass"
    case boneMass = "bone_mass"
    case bodyWaterMass = "body_water_mass"
    case bodyFat = "body_fat"
    case height
    case heartRate = "heart_rate"
    case restingHeartRate = "resting_heart_rate"
    case hrvRmssd = "hrv_rmssd"
    case vo2Max = "vo2_max"
    case steps
    case activeEnergy = "active_energy"
    case totalEnergy = "total_energy"
    case sleep
    case exercise

    public var wire: String { rawValue }

    /// Set for the single-number types.
    public var valueKey: String? {
        switch self {
        case .bodyMass, .leanMass, .boneMass, .bodyWaterMass: "kg"
        case .bodyFat: "percent"
        case .height: "m"
        case .restingHeartRate: "bpm"
        case .hrvRmssd: "ms"
        case .vo2Max: "ml_per_kg_min"
        case .steps: "count"
        case .activeEnergy, .totalEnergy: "kcal"
        case .heartRate, .sleep, .exercise: nil
        }
    }
}

public enum SleepStageType: String, Sendable {
    case awake, light, deep, rem, sleeping
    case outOfBed = "out_of_bed"
    case unknown

    public var wire: String { rawValue }
}

/// A time with the UTC offset it is written with: the backend takes the day from it.
public struct HealthInstant: Equatable, Sendable {
    public let date: Date
    public let offsetSeconds: Int

    public init(_ date: Date, offsetSeconds: Int = 0) {
        self.date = date
        self.offsetSeconds = offsetSeconds
    }

    /// ISO 8601 with offset, `Z` for none, milliseconds only when there are some.
    public var iso: String {
        // An offset is at most 18 hours and whole minutes.
        let offset = max(-64_800, min(64_800, offsetSeconds)) / 60
        let seconds = date.timeIntervalSince1970
        guard seconds.isFinite, abs(seconds) < 1e11 else { return "1970-01-01T00:00:00Z" }
        let ms = Int64((seconds * 1000).rounded()) + Int64(offset) * 60_000
        let fraction = Int((ms % 1000 + 1000) % 1000)
        var time = time_t((ms - Int64(fraction)) / 1000)
        var parts = tm()
        gmtime_r(&time, &parts)
        var text = String(
            format: "%04d-%02d-%02dT%02d:%02d:%02d",
            Int(parts.tm_year) + 1900, Int(parts.tm_mon) + 1, Int(parts.tm_mday),
            Int(parts.tm_hour), Int(parts.tm_min), Int(parts.tm_sec))
        if fraction != 0 {
            var digits = String(format: "%03d", fraction)
            while digits.hasSuffix("0") { digits.removeLast() }
            text += "." + digits
        }
        if offset == 0 { return text + "Z" }
        return text + String(format: "%@%02d:%02d", offset < 0 ? "-" : "+", abs(offset) / 60, abs(offset) % 60)
    }
}

public struct HeartRateSample: Equatable, Sendable {
    public let at: HealthInstant
    public let bpm: Int

    public init(at: HealthInstant, bpm: Int) {
        self.at = at
        self.bpm = bpm
    }
}

public struct SleepStage: Equatable, Sendable {
    public let stage: SleepStageType
    public let startAt: HealthInstant
    public let endAt: HealthInstant

    public init(stage: SleepStageType, startAt: HealthInstant, endAt: HealthInstant) {
        self.stage = stage
        self.startAt = startAt
        self.endAt = endAt
    }
}

public struct ExerciseData: Equatable, Sendable {
    public var exerciseType: String
    public var title: String?
    public var distanceM: Double?
    public var activeKcal: Double?
    public var totalKcal: Double?
    public var elevationGainM: Double?
    public var maxSpeedMps: Double?
    public var steps: Int?

    public init(
        exerciseType: String,
        title: String? = nil,
        distanceM: Double? = nil,
        activeKcal: Double? = nil,
        totalKcal: Double? = nil,
        elevationGainM: Double? = nil,
        maxSpeedMps: Double? = nil,
        steps: Int? = nil
    ) {
        self.exerciseType = exerciseType
        self.title = title
        self.distanceM = distanceM
        self.activeKcal = activeKcal
        self.totalKcal = totalKcal
        self.elevationGainM = elevationGainM
        self.maxSpeedMps = maxSpeedMps
        self.steps = steps
    }
}

/// The `data` object of a record, SI units.
public enum HealthData: Equatable, Sendable {
    /// The one number of a type with a `valueKey`.
    case value(Double)
    /// The same for counts and bpm.
    case count(Int)
    case heartRate([HeartRateSample])
    case sleep([SleepStage])
    case exercise(ExerciseData)
}

public struct HealthRecord: Equatable, Sendable {
    /// The record's id in the health store.
    public var id: String
    public var type: HealthType
    public var startAt: HealthInstant
    public var endAt: HealthInstant?
    /// Identifier of the app or device that wrote it.
    public var source: String?
    public var data: HealthData

    public init(
        id: String,
        type: HealthType,
        startAt: HealthInstant,
        endAt: HealthInstant? = nil,
        source: String? = nil,
        data: HealthData
    ) {
        self.id = id
        self.type = type
        self.startAt = startAt
        self.endAt = endAt
        self.source = source
        self.data = data
    }
}
