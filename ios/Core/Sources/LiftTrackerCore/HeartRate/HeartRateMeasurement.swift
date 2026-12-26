// SPDX-License-Identifier: AGPL-3.0-or-later

/// Encoder and decoder of the Heart Rate Measurement characteristic (0x2A37); see `docs/ble-protocol.md`.
public enum HeartRateMeasurement {
    /// A reading older than this is considered lost.
    public static let staleAfterMs: Int64 = 10_000

    /// Flags: sensor contact supported and detected, 8-bit value.
    public static let flagsContact: UInt8 = 0x06

    /// Flags: sensor contact supported, not detected, 8-bit value.
    public static let flagsNoContact: UInt8 = 0x04

    /// The bpm of a received value, or nil when it is no reading: the sensor supports contact
    /// detection and has no contact, the value is 0, or the bytes are too few.
    public static func parse(_ value: [UInt8]) -> Int? {
        guard let flags = value.first else { return nil }
        let noContact = flags & 0x04 != 0 && flags & 0x02 == 0
        let wide = flags & 0x01 != 0
        if noContact || value.count < (wide ? 3 : 2) { return nil }
        let low = Int(value[1])
        let bpm = wide ? low | (Int(value[2]) << 8) : low
        return bpm > 0 ? bpm : nil
    }

    /// Two bytes: flags and bpm. A fresh reading (age below `staleAfterMs`) gives `[0x06, bpm]`
    /// with bpm clamped to 1...255, otherwise `[0x04, 0]`.
    public static func encode(_ bpm: Int, ageMs: Int64) -> [UInt8] {
        ageMs >= 0 && ageMs < staleAfterMs
            ? [flagsContact, UInt8(min(max(bpm, 1), 255))]
            : [flagsNoContact, 0]
    }
}
