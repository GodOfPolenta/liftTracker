// SPDX-License-Identifier: AGPL-3.0-or-later

/// The heart rate range to hold and the highest incline allowed for it (docs/treadmill.md).
public struct HeartRange: Equatable, Sendable {
    public static let minBpm = 80
    public static let maxBpm = 200
    public static let minWidth = 5
    public static let defaultLow = 115
    public static let defaultHigh = 135
    public static let defaultMaxIncline = 6.0

    public var lowBpm: Int
    public var highBpm: Int
    public var maxInclinePercent: Double

    public init(
        lowBpm: Int = HeartRange.defaultLow,
        highBpm: Int = HeartRange.defaultHigh,
        maxInclinePercent: Double = HeartRange.defaultMaxIncline
    ) {
        self.lowBpm = lowBpm
        self.highBpm = highBpm
        self.maxInclinePercent = maxInclinePercent
    }

    /// Within 80 to 200 bpm; `highBpm` is pushed up to stay `minWidth` above.
    public func withLow(_ bpm: Int) -> HeartRange {
        let low = min(max(bpm, Self.minBpm), Self.maxBpm - Self.minWidth)
        let high = min(max(highBpm, low + Self.minWidth), Self.maxBpm)
        return HeartRange(lowBpm: low, highBpm: high, maxInclinePercent: maxInclinePercent)
    }

    /// Within 80 to 200 bpm; `lowBpm` is pushed down to stay `minWidth` below.
    public func withHigh(_ bpm: Int) -> HeartRange {
        let high = min(max(bpm, Self.minBpm + Self.minWidth), Self.maxBpm)
        let low = min(max(lowBpm, Self.minBpm), high - Self.minWidth)
        return HeartRange(lowBpm: low, highBpm: high, maxInclinePercent: maxInclinePercent)
    }

    /// Never below 0 or above the machine's own maximum.
    public func withMaxIncline(_ percent: Double, machineMaxPercent: Double) -> HeartRange {
        var range = self
        range.maxInclinePercent = min(max(percent, 0), max(machineMaxPercent, 0))
        return range
    }
}
