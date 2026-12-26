// SPDX-License-Identifier: AGPL-3.0-or-later

/// Whether the heart rate may be wrong after a sudden fall, so that the incline must not be raised
/// (docs/treadmill.md, "Reading in doubt"). Its memory outlasts the times without readings.
struct HeartDoubt {
    /// A sudden fall that has not recovered yet.
    private(set) var fell = false

    /// The value it fell from, while `fell`.
    private var peak = 0.0

    private var topSpeed: Double?
    private var topIncline: Double?
    private var easedMs: Int64?

    /// Time and value of the readings of the last 15 s.
    private var readings: [(atMs: Int64, bpm: Int)] = []

    /// The mean at each of the last 60 ticks with a reading.
    private var means: [Double] = []

    private static let windowMs: Int64 = 15_000
    private static let easingMs: Int64 = 120_000
    private static let minReadings = 10
    private static let peakTicks = 60
    private static let fallBpm = 15.0
    private static let recoveredBpm = 10.0
    private static let slowerMps = 0.1
    private static let flatterPercent = 0.5
    private static let epsilon = 1e-6

    /// The belt became easier less than 120 s ago: the pulse falls for real.
    func easing(_ atMs: Int64) -> Bool {
        guard let easedMs else { return false }
        return atMs - easedMs < Self.easingMs
    }

    mutating func clear() {
        fell = false
        topSpeed = nil
        topIncline = nil
        easedMs = nil
        readings.removeAll()
        means.removeAll()
    }

    /// Once per tick with the belt moving, also without a reading.
    mutating func feed(_ input: InclineInput) {
        follow(input)
        guard let bpm = input.bpm else { return }
        readings.append((input.atMs, bpm))
        while let first = readings.first, first.atMs <= input.atMs - Self.windowMs { readings.removeFirst() }
        if readings.count < Self.minReadings { return }
        let now = Double(readings.reduce(0) { $0 + $1.bpm }) / Double(readings.count)
        if fell && now >= peak - Self.recoveredBpm { fell = false }
        if easing(input.atMs) { return }
        means.append(now)
        if means.count > Self.peakTicks { means.removeFirst() }
        let highest = means.max() ?? now
        if !fell && highest - now > Self.fallBpm {
            fell = true
            peak = highest
        }
    }

    /// Speed and incline are compared with the highest since the belt last became easier.
    private mutating func follow(_ input: InclineInput) {
        let slower = Self.dropped(topSpeed, input.speedMps, by: Self.slowerMps)
        let flatter = Self.dropped(topIncline, input.inclinePercent, by: Self.flatterPercent)
        topSpeed = Self.top(topSpeed, input.speedMps, dropped: slower)
        topIncline = Self.top(topIncline, input.inclinePercent, dropped: flatter)
        if slower || flatter {
            easedMs = input.atMs
            means.removeAll()
        }
    }

    private static func dropped(_ top: Double?, _ value: Double?, by: Double) -> Bool {
        guard let top, let value else { return false }
        return top - value >= by - epsilon
    }

    private static func top(_ top: Double?, _ value: Double?, dropped: Bool) -> Double? {
        guard let value else { return top }
        guard let top, !dropped else { return value }
        return max(top, value)
    }
}
