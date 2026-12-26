// SPDX-License-Identifier: AGPL-3.0-or-later

// The data of the machines other than a treadmill. The bits and sizes are in docs/cardio-machines.md. All throw
// `MalformedFtmsData` for a value shorter than its flags say.

/// Indoor Bike Data (2ad2).
public enum BikeData {
    // Bytes announced by each flag bit, with a resistance of one byte.
    private static let sizes = [2, 2, 2, 2, 3, 1, 2, 2, 5, 1, 1, 2, 2]

    public static func parse(_ value: [UInt8]) throws -> MachineData {
        var r = ByteReader(value)
        let flags = try r.u16()
        let byteResistance = hasByteResistance(value.count, flags: flags, flagBytes: 2, sizes: sizes)
        var d = MachineData()
        if !flags.has(0) { d.speedMps = try r.speedMps() }
        if flags.has(1) { d.averageSpeedMps = try r.speedMps() }
        if flags.has(2) { d.cadencePerMin = Double(try r.u16()) * 0.5 }
        if flags.has(3) { try r.skip(2) }
        if flags.has(4) { d.totalDistanceM = try r.u24() }
        if flags.has(5) { d.resistanceLevel = Double(byteResistance ? try r.u8() : try r.s16()) }
        if flags.has(6) { d.powerOutputW = try r.s16() }
        if flags.has(7) { try r.skip(2) }
        try d.readEffort(&r, flags, from: 8)
        return d
    }
}

/// Cross Trainer Data (2ace); its flags are 24 bit.
public enum EllipticalData {
    // Bytes announced by each flag bit, with a resistance of one byte.
    private static let sizes = [2, 2, 3, 4, 2, 4, 4, 1, 2, 2, 5, 1, 1, 2, 2]

    public static func parse(_ value: [UInt8]) throws -> MachineData {
        var r = ByteReader(value)
        let flags = try r.u24()
        let byteResistance = hasByteResistance(value.count, flags: flags, flagBytes: 3, sizes: sizes)
        var d = MachineData()
        if !flags.has(0) { d.speedMps = try r.speedMps() }
        if flags.has(1) { d.averageSpeedMps = try r.speedMps() }
        if flags.has(2) { d.totalDistanceM = try r.u24() }
        if flags.has(3) {
            d.cadencePerMin = Double(try r.u16())
            try r.skip(2)
        }
        if flags.has(4) { try r.skip(2) }
        if flags.has(5) {
            d.positiveElevationGainM = Double(try r.u16())
            d.negativeElevationGainM = Double(try r.u16())
        }
        if flags.has(6) {
            d.inclinationPercent = Double(try r.s16()) * 0.1
            d.rampAngleDeg = Double(try r.s16()) * 0.1
        }
        if flags.has(7) { d.resistanceLevel = byteResistance ? Double(try r.u8()) : Double(try r.s16()) * 0.1 }
        if flags.has(8) { d.powerOutputW = try r.s16() }
        if flags.has(9) { try r.skip(2) }
        try d.readEffort(&r, flags, from: 10)
        return d
    }
}

/// Rower Data (2ad1). The pace becomes a speed.
public enum RowerData {
    // Bytes announced by each flag bit, with a resistance of one byte.
    private static let sizes = [3, 1, 3, 2, 2, 2, 2, 1, 5, 1, 1, 2, 2]

    public static func parse(_ value: [UInt8]) throws -> MachineData {
        var r = ByteReader(value)
        let flags = try r.u16()
        let byteResistance = hasByteResistance(value.count, flags: flags, flagBytes: 2, sizes: sizes)
        var d = MachineData()
        if !flags.has(0) {
            d.cadencePerMin = Double(try r.u8()) * 0.5
            try r.skip(2)
        }
        if flags.has(1) { try r.skip(1) }
        if flags.has(2) { d.totalDistanceM = try r.u24() }
        if flags.has(3) { d.speedMps = speed(try r.u16()) }
        if flags.has(4) { d.averageSpeedMps = speed(try r.u16()) }
        if flags.has(5) { d.powerOutputW = try r.s16() }
        if flags.has(6) { try r.skip(2) }
        if flags.has(7) { d.resistanceLevel = Double(byteResistance ? try r.u8() : try r.s16()) }
        try d.readEffort(&r, flags, from: 8)
        return d
    }

    /// `pace` is in seconds per 500 m.
    private static func speed(_ pace: Int) -> Double { pace == 0 || pace == 0xFFFF ? 0 : 500 / Double(pace) }
}

/// Step Climber Data (2acf).
public enum StepClimberData {
    public static func parse(_ value: [UInt8]) throws -> MachineData {
        var r = ByteReader(value)
        let flags = try r.u16()
        var d = MachineData()
        // Floors and step count.
        if !flags.has(0) { try r.skip(4) }
        if flags.has(1) { d.cadencePerMin = Double(try r.u16()) }
        if flags.has(2) { try r.skip(2) }
        if flags.has(3) { d.positiveElevationGainM = Double(try r.u16()) }
        try d.readEffort(&r, flags, from: 4)
        return d
    }
}

/// Stair Climber Data (2ad0).
public enum StairClimberData {
    public static func parse(_ value: [UInt8]) throws -> MachineData {
        var r = ByteReader(value)
        let flags = try r.u16()
        var d = MachineData()
        // Floors.
        if !flags.has(0) { try r.skip(2) }
        if flags.has(1) { d.cadencePerMin = Double(try r.u16()) }
        if flags.has(2) { try r.skip(2) }
        if flags.has(3) { d.positiveElevationGainM = Double(try r.u16()) }
        // Stride count.
        if flags.has(4) { try r.skip(2) }
        try d.readEffort(&r, flags, from: 5)
        return d
    }
}
