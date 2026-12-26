// SPDX-License-Identifier: AGPL-3.0-or-later

/// The turns of the crank as a sensor counts them; `time` is that of the last turn, in 1/1024 s.
public struct CrankRevolutions: Equatable, Sendable {
    public let turns: Int
    public let time: Int

    public init(turns: Int, time: Int) {
        self.turns = turns
        self.time = time
    }
}

private let wheelBytes = 6

extension ByteReader {
    fileprivate mutating func crank() throws -> CrankRevolutions {
        CrankRevolutions(turns: try u16(), time: try u16())
    }
}

/// Cycling Power Measurement (2a63).
public struct CyclingPowerMeasurement: Equatable, Sendable {
    public let powerW: Int
    public let crank: CrankRevolutions?

    public static func parse(_ value: [UInt8]) throws -> CyclingPowerMeasurement {
        var r = ByteReader(value)
        let flags = try r.u16()
        let power = try r.s16()
        if flags.has(0) { try r.skip(1) }
        if flags.has(2) { try r.skip(2) }
        if flags.has(4) { try r.skip(wheelBytes) }
        return CyclingPowerMeasurement(powerW: power, crank: flags.has(5) ? try r.crank() : nil)
    }
}

/// CSC Measurement (2a5b); only the crank is read.
public struct CscMeasurement: Equatable, Sendable {
    public let crank: CrankRevolutions?

    public static func parse(_ value: [UInt8]) throws -> CscMeasurement {
        var r = ByteReader(value)
        let flags = try r.u8()
        if flags.has(0) { try r.skip(wheelBytes) }
        return CscMeasurement(crank: flags.has(1) ? try r.crank() : nil)
    }
}

/// The cadence from the crank counter of one connection.
public struct CrankCadence {
    public static let holdMs: Int64 = 3_000
    private static let maxPerMinute = 250.0

    private var last: CrankRevolutions?
    private var turnedMs: Int64 = 0
    private var cadence: Double?

    public init() {}

    /// Pedal turns per minute after `crank`, which arrived at `atMs`; nil while not known.
    public mutating func update(_ crank: CrankRevolutions, atMs: Int64) -> Double? {
        guard let previous = last else {
            last = crank
            turnedMs = atMs
            return nil
        }
        let turns = (crank.turns - previous.turns) & 0xFFFF
        let time = (crank.time - previous.time) & 0xFFFF
        if turns != 0 && time != 0 {
            last = crank
            turnedMs = atMs
            let perMinute = Double(turns) * 60 * 1024 / Double(time)
            if perMinute <= Self.maxPerMinute { cadence = perMinute }
        } else if atMs - turnedMs >= Self.holdMs {
            cadence = 0
        }
        return cadence
    }
}
