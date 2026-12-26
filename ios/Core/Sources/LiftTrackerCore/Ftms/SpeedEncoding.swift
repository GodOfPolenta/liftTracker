// SPDX-License-Identifier: AGPL-3.0-or-later

/// Encodings of a Set Target Speed request tried by the treadmill probe when a machine
/// rejects the standard one. Only `standard` follows FTMS (uint16 little-endian, 0.01 km/h);
/// the others reproduce mistakes seen in some firmwares. A machine that does not use a
/// variant reads it as an invalid or out-of-range speed and rejects it.
public enum SpeedEncoding: CaseIterable, Sendable {
    case standard, tenthsU16, tenthsU8, hundredthsBigEndian

    public var label: String {
        switch self {
        case .standard: "u16 LE, 0.01 km/h"
        case .tenthsU16: "u16 LE, 0.1 km/h"
        case .tenthsU8: "u8, 0.1 km/h"
        case .hundredthsBigEndian: "u16 BE, 0.01 km/h"
        }
    }

    /// Nil when the speed is out of range.
    public func encode(_ speedKmh: Double) -> [UInt8]? {
        let op = ControlPoint.opSetTargetSpeed
        let hundredthsValue = ftmsRound(speedKmh * 100)
        guard hundredthsValue >= 0, hundredthsValue <= 0xFFFF else { return nil }
        let hundredths = Int(hundredthsValue)
        let tenths = Int(ftmsRound(speedKmh * 10))
        func low(_ v: Int) -> UInt8 { UInt8(v & 0xFF) }
        func high(_ v: Int) -> UInt8 { UInt8((v >> 8) & 0xFF) }
        switch self {
        case .standard: return [op, low(hundredths), high(hundredths)]
        case .tenthsU16: return [op, low(tenths), high(tenths)]
        case .tenthsU8: return [op, low(tenths)]
        case .hundredthsBigEndian: return [op, high(hundredths), low(hundredths)]
        }
    }
}
