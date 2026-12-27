// SPDX-License-Identifier: AGPL-3.0-or-later

/// Supported Resistance Level Range (2ad6), in levels.
public struct ResistanceRange: Equatable, Sendable {
    public let min: Double
    public let max: Double
    public let increment: Double

    public init(min: Double, max: Double, increment: Double) {
        self.min = min
        self.max = max
        self.increment = increment
    }

    public static func parse(_ value: [UInt8]) throws -> ResistanceRange {
        var r = ByteReader(value)
        let min = try r.s16()
        let max = try r.s16()
        let increment = try r.u16()
        return ResistanceRange(min: Double(min) / 10, max: Double(max) / 10, increment: Double(increment) / 10)
    }

    /// The range when a level can be chosen in it.
    public var usable: ResistanceRange? { max > min && increment > 0 ? self : nil }
}

/// The level to send for one press: one step of the app from the value the machine reports, else from
/// the last one accepted; with neither, the lowest. A step is the machine's, at least 1, or a twentieth
/// of the range when that is more. `range` must be usable.
public func nextLevel(_ range: ResistanceRange, reported: Double?, lastAccepted: Double?, up: Bool) -> Double {
    guard let from = reported ?? lastAccepted else { return range.min }
    let twentieth = ((range.max - range.min) / 20 / range.increment + 1e-9).rounded(.down) * range.increment
    let step = max(range.increment, 1, twentieth)
    let target = up ? from + step : from - step
    // A multiple of the machine's step, counted from the lowest.
    let level = range.min + ftmsRound((target - range.min) / range.increment) * range.increment
    return ftmsRound(min(max(level, range.min), range.max) * 10) / 10
}

/// The level a machine means by `raw`: some report ten times the level, seen by being above the
/// highest one `range` declares while their tenth is within it.
public func scaledLevel(_ raw: Double, _ range: ResistanceRange?) -> Double {
    guard let range, raw > range.max, raw / 10 >= range.min, raw / 10 <= range.max else { return raw }
    return raw / 10
}
