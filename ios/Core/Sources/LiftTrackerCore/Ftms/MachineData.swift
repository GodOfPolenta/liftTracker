// SPDX-License-Identifier: AGPL-3.0-or-later

/// One notification of a cardio machine (docs/cardio-machines.md). `parse` reads Treadmill Data
/// (FTMS 1.0, section 4.9); the other kinds have their own parsers. Fields the machine does not
/// send are nil. Values are converted to SI units: speeds in m/s, distances in metres,
/// inclination in percent, angles in degrees, energy in kilocalories, times in seconds.
public struct MachineData: Equatable, Sendable {
    public var speedMps: Double?
    public var averageSpeedMps: Double?
    public var totalDistanceM: Int?
    public var inclinationPercent: Double?
    public var rampAngleDeg: Double?
    public var positiveElevationGainM: Double?
    public var negativeElevationGainM: Double?
    public var instantaneousPaceKmPerMin: Double?
    public var averagePaceKmPerMin: Double?
    public var totalEnergyKcal: Int?
    public var energyPerHourKcal: Int?
    public var energyPerMinuteKcal: Int?
    public var heartRateBpm: Int?
    public var metabolicEquivalent: Double?
    public var elapsedTimeS: Int?
    public var remainingTimeS: Int?
    public var forceOnBeltN: Int?
    public var powerOutputW: Int?
    /// Pedal turns, strokes or steps per minute, by the kind of the machine.
    public var cadencePerMin: Double?
    /// Resistance level, without a unit.
    public var resistanceLevel: Double?

    public init(
        speedMps: Double? = nil,
        averageSpeedMps: Double? = nil,
        totalDistanceM: Int? = nil,
        inclinationPercent: Double? = nil,
        rampAngleDeg: Double? = nil,
        positiveElevationGainM: Double? = nil,
        negativeElevationGainM: Double? = nil,
        instantaneousPaceKmPerMin: Double? = nil,
        averagePaceKmPerMin: Double? = nil,
        totalEnergyKcal: Int? = nil,
        energyPerHourKcal: Int? = nil,
        energyPerMinuteKcal: Int? = nil,
        heartRateBpm: Int? = nil,
        metabolicEquivalent: Double? = nil,
        elapsedTimeS: Int? = nil,
        remainingTimeS: Int? = nil,
        forceOnBeltN: Int? = nil,
        powerOutputW: Int? = nil,
        cadencePerMin: Double? = nil,
        resistanceLevel: Double? = nil
    ) {
        self.speedMps = speedMps
        self.averageSpeedMps = averageSpeedMps
        self.totalDistanceM = totalDistanceM
        self.inclinationPercent = inclinationPercent
        self.rampAngleDeg = rampAngleDeg
        self.positiveElevationGainM = positiveElevationGainM
        self.negativeElevationGainM = negativeElevationGainM
        self.instantaneousPaceKmPerMin = instantaneousPaceKmPerMin
        self.averagePaceKmPerMin = averagePaceKmPerMin
        self.totalEnergyKcal = totalEnergyKcal
        self.energyPerHourKcal = energyPerHourKcal
        self.energyPerMinuteKcal = energyPerMinuteKcal
        self.heartRateBpm = heartRateBpm
        self.metabolicEquivalent = metabolicEquivalent
        self.elapsedTimeS = elapsedTimeS
        self.remainingTimeS = remainingTimeS
        self.forceOnBeltN = forceOnBeltN
        self.powerOutputW = powerOutputW
        self.cadencePerMin = cadencePerMin
        self.resistanceLevel = resistanceLevel
    }

    // Flag bits. Bit 0 ("More Data") is inverted: the speed is present when it is 0.
    private enum Flag {
        static let moreData = 1 << 0
        static let averageSpeed = 1 << 1
        static let totalDistance = 1 << 2
        static let inclination = 1 << 3
        static let elevationGain = 1 << 4
        static let instantaneousPace = 1 << 5
        static let averagePace = 1 << 6
        static let expendedEnergy = 1 << 7
        static let heartRate = 1 << 8
        static let metabolicEquivalent = 1 << 9
        static let elapsedTime = 1 << 10
        static let remainingTime = 1 << 11
        static let forceAndPower = 1 << 12
    }

    /// Parses a Treadmill Data value. Throws `MalformedFtmsData` if it is shorter than its flags say.
    public static func parse(_ value: [UInt8]) throws -> MachineData {
        var r = ByteReader(value)
        let flags = try r.u16()
        func has(_ flag: Int) -> Bool { flags & flag != 0 }
        func speed() throws -> Double { Double(try r.u16()) * 0.01 * (1 / 3.6) }
        var d = MachineData()
        if !has(Flag.moreData) { d.speedMps = try speed() }
        if has(Flag.averageSpeed) { d.averageSpeedMps = try speed() }
        if has(Flag.totalDistance) { d.totalDistanceM = try r.u24() }
        if has(Flag.inclination) {
            d.inclinationPercent = Double(try r.s16()) * 0.1
            d.rampAngleDeg = Double(try r.s16()) * 0.1
        }
        if has(Flag.elevationGain) {
            d.positiveElevationGainM = Double(try r.u16()) * 0.1
            d.negativeElevationGainM = Double(try r.u16()) * 0.1
        }
        if has(Flag.instantaneousPace) { d.instantaneousPaceKmPerMin = Double(try r.u8()) * 0.1 }
        if has(Flag.averagePace) { d.averagePaceKmPerMin = Double(try r.u8()) * 0.1 }
        if has(Flag.expendedEnergy) {
            d.totalEnergyKcal = try r.u16()
            d.energyPerHourKcal = try r.u16()
            d.energyPerMinuteKcal = try r.u8()
        }
        if has(Flag.heartRate) { d.heartRateBpm = try r.u8() }
        if has(Flag.metabolicEquivalent) { d.metabolicEquivalent = Double(try r.u8()) * 0.1 }
        if has(Flag.elapsedTime) { d.elapsedTimeS = try r.u16() }
        if has(Flag.remainingTime) { d.remainingTimeS = try r.u16() }
        if has(Flag.forceAndPower) {
            d.forceOnBeltN = try r.s16()
            d.powerOutputW = try r.s16()
        }
        return d
    }
}
