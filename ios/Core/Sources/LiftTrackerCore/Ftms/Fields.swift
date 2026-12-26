// SPDX-License-Identifier: AGPL-3.0-or-later

// Fields that several data characteristics share.

extension Int {
    /// A bit of the flags.
    func has(_ bit: Int) -> Bool { self & (1 << bit) != 0 }
}

extension ByteReader {
    mutating func speedMps() throws -> Double { Double(try u16()) * 0.01 * (1 / 3.6) }

    mutating func skip(_ bytes: Int) throws {
        for _ in 0..<bytes { _ = try u8() }
    }
}

extension MachineData {
    /// Energy, heart rate, metabolic equivalent and times, announced by consecutive bits from `bit` on.
    mutating func readEffort(_ r: inout ByteReader, _ flags: Int, from bit: Int) throws {
        if flags.has(bit) {
            totalEnergyKcal = try r.u16()
            energyPerHourKcal = try r.u16()
            energyPerMinuteKcal = try r.u8()
        }
        if flags.has(bit + 1) { heartRateBpm = try r.u8() }
        if flags.has(bit + 2) { metabolicEquivalent = Double(try r.u8()) * 0.1 }
        if flags.has(bit + 3) { elapsedTimeS = try r.u16() }
        if flags.has(bit + 4) { remainingTimeS = try r.u16() }
    }
}

/// Whether the resistance is one byte and not two: the value is exactly as long as with one byte.
/// `sizes` are the bytes each flag bit announces, with one for the resistance; bit 0 announces its
/// fields when it is 0.
func hasByteResistance(_ length: Int, flags: Int, flagBytes: Int, sizes: [Int]) -> Bool {
    length == flagBytes + sizes.enumerated().reduce(0) { sum, field in
        flags.has(field.offset) != (field.offset == 0) ? sum + field.element : sum
    }
}
