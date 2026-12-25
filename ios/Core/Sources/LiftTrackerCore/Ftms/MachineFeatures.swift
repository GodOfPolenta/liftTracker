// SPDX-License-Identifier: AGPL-3.0-or-later

/// Fitness Machine Feature value (FTMS 1.0, section 4.3): what the machine reports and accepts.
public struct MachineFeatures: Equatable, Sendable {
    public let features: Set<MachineFeature>
    public let targetSettings: Set<TargetSetting>

    public static func parse(_ value: [UInt8]) throws -> MachineFeatures {
        var r = ByteReader(value)
        let features = try r.u32()
        let targets = try r.u32()
        return MachineFeatures(
            features: Set(MachineFeature.allCases.filter { (features >> $0.rawValue) & 1 == 1 }),
            targetSettings: Set(TargetSetting.allCases.filter { (targets >> $0.rawValue) & 1 == 1 })
        )
    }
}

/// Fitness Machine Features, in bit order.
public enum MachineFeature: Int, CaseIterable, Sendable {
    case averageSpeed, cadence, totalDistance, inclination, elevationGain, pace, stepCount, resistanceLevel
    case strideCount, expendedEnergy, heartRateMeasurement, metabolicEquivalent, elapsedTime, remainingTime
    case powerMeasurement, forceOnBeltAndPowerOutput, userDataRetention
}

/// Target Setting Features (what the control point accepts), in bit order.
public enum TargetSetting: Int, CaseIterable, Sendable {
    case speed, inclination, resistance, power, heartRate, expendedEnergy, stepNumber, strideNumber, distance
    case trainingTime, timeInTwoHeartRateZones, timeInThreeHeartRateZones, timeInFiveHeartRateZones
    case indoorBikeSimulation, wheelCircumference, spinDownControl, cadence
}

/// Supported Speed Range (section 4.13), in m/s.
public struct SpeedRange: Equatable, Sendable {
    public let minMps: Double
    public let maxMps: Double
    public let incrementMps: Double

    public static func parse(_ value: [UInt8]) throws -> SpeedRange {
        let unit = 0.01 / 3.6
        var r = ByteReader(value)
        let min = try r.u16()
        let max = try r.u16()
        let increment = try r.u16()
        return SpeedRange(
            minMps: Double(min) * unit, maxMps: Double(max) * unit, incrementMps: Double(increment) * unit
        )
    }
}

/// Supported Inclination Range (section 4.14), in percent.
public struct InclinationRange: Equatable, Sendable {
    public let minPercent: Double
    public let maxPercent: Double
    public let incrementPercent: Double

    public init(minPercent: Double, maxPercent: Double, incrementPercent: Double) {
        self.minPercent = minPercent
        self.maxPercent = maxPercent
        self.incrementPercent = incrementPercent
    }

    public static func parse(_ value: [UInt8]) throws -> InclinationRange {
        var r = ByteReader(value)
        let min = try r.s16()
        let max = try r.s16()
        let increment = try r.u16()
        return InclinationRange(
            minPercent: Double(min) * 0.1, maxPercent: Double(max) * 0.1, incrementPercent: Double(increment) * 0.1
        )
    }

    /// The range when it can be used to hold a heart rate: positive increment and maximum.
    public var usable: InclinationRange? {
        incrementPercent > 0 && maxPercent > 0 && maxPercent > minPercent ? self : nil
    }
}
