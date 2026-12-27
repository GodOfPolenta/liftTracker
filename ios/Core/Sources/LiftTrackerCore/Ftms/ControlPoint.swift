// SPDX-License-Identifier: AGPL-3.0-or-later

/// Fitness Machine Control Point requests (FTMS 1.0, section 4.16). The client must
/// subscribe to the control point's indications and send `requestControl` before any other
/// request; the machine answers every request with a `ControlPointResponse`.
public enum ControlPoint {
    public static let opRequestControl: UInt8 = 0x00
    public static let opReset: UInt8 = 0x01
    public static let opSetTargetSpeed: UInt8 = 0x02
    public static let opSetTargetInclination: UInt8 = 0x03
    public static let opSetTargetResistance: UInt8 = 0x04
    public static let opStartOrResume: UInt8 = 0x07
    public static let opStopOrPause: UInt8 = 0x08
    public static let opResponse: UInt8 = 0x80

    private static let stopValue: UInt8 = 0x01
    private static let pauseValue: UInt8 = 0x02

    public static func requestControl() -> [UInt8] { [opRequestControl] }

    public static func reset() -> [UInt8] { [opReset] }

    public static func startOrResume() -> [UInt8] { [opStartOrResume] }

    public static func stop() -> [UInt8] { [opStopOrPause, stopValue] }

    public static func pause() -> [UInt8] { [opStopOrPause, pauseValue] }

    /// Target speed in m/s, sent in units of 0.01 km/h; nil when out of range.
    public static func setTargetSpeed(_ speedMps: Double) -> [UInt8]? {
        let units = ftmsRound(speedMps * 3.6 * 100)
        guard units >= 0, units <= 0xFFFF else { return nil }
        return withU16(opSetTargetSpeed, Int(units))
    }

    /// Target inclination in percent, sent in units of 0.1 %; nil when out of range.
    public static func setTargetInclination(_ percent: Double) -> [UInt8]? {
        let units = ftmsRound(percent * 10)
        guard units >= Double(Int16.min), units <= Double(Int16.max) else { return nil }
        return withU16(opSetTargetInclination, Int(units) & 0xFFFF)
    }

    /// Target resistance level, sent in units of 0.1; nil when out of range.
    public static func setTargetResistance(_ level: Double) -> [UInt8]? {
        let units = ftmsRound(level * 10)
        guard units >= Double(Int16.min), units <= Double(Int16.max) else { return nil }
        return withU16(opSetTargetResistance, Int(units) & 0xFFFF)
    }

    private static func withU16(_ op: UInt8, _ value: Int) -> [UInt8] {
        [op, UInt8(value & 0xFF), UInt8((value >> 8) & 0xFF)]
    }
}

/// Result codes of a control point response.
public enum ControlPointResult: CaseIterable, Sendable {
    case success, notSupported, invalidParameter, operationFailed, controlNotPermitted, unknown

    public var code: Int {
        switch self {
        case .success: 0x01
        case .notSupported: 0x02
        case .invalidParameter: 0x03
        case .operationFailed: 0x04
        case .controlNotPermitted: 0x05
        case .unknown: -1
        }
    }

    public static func of(_ code: Int) -> ControlPointResult { allCases.first { $0.code == code } ?? .unknown }
}

/// A control point indication answering the request with opcode `requestOp`.
public struct ControlPointResponse: Equatable, Sendable {
    public let requestOp: UInt8
    public let result: ControlPointResult

    public init(requestOp: UInt8, result: ControlPointResult) {
        self.requestOp = requestOp
        self.result = result
    }

    /// Parses a response indication, or returns nil when the value is not a response.
    public static func parse(_ value: [UInt8]) -> ControlPointResponse? {
        guard value.count >= 3, value[0] == ControlPoint.opResponse else { return nil }
        return ControlPointResponse(requestOp: value[1], result: .of(Int(value[2])))
    }
}
