// SPDX-License-Identifier: AGPL-3.0-or-later

/// What the incline control is doing; the raw value is the name in the test log.
public enum InclineStatus: String, Sendable {
    case off, holding, raising, lowering
    case waitingHeartRate = "waiting_heart_rate"
    case waitingIncline = "waiting_incline"
    case beltStill = "belt_still"
    /// Not raising: the heart rate reading fell all at once.
    case heartRateFell = "heart_rate_fell"
    /// Not raising: the heart rate is far below the range.
    case heartRateTooLow = "heart_rate_too_low"
}

/// Why the control turned itself off.
public enum InclineOff: String, Sendable {
    case manualChange = "manual_change"
    case commandFailed = "command_failed"
    case linkLost = "link_lost"
    case sessionEnded = "session_ended"
}

/// One decision's worth of data; each value is nil unless it is fresh.
public struct InclineInput: Sendable {
    public let atMs: Int64
    public let bpm: Int?
    public let speedMps: Double?
    public let inclinePercent: Double?

    public init(atMs: Int64, bpm: Int?, speedMps: Double?, inclinePercent: Double?) {
        self.atMs = atMs
        self.bpm = bpm
        self.speedMps = speedMps
        self.inclinePercent = inclinePercent
    }
}

/// Holds a heart rate range with the incline (docs/treadmill.md, "Holding a heart rate range").
/// It only says which incline to set; it never deals with the speed. Fed once per second,
/// every command answered with `commandResult`. In any doubt it asks for nothing.
public final class InclineControl {
    public static let settleMs: Int64 = 20_000
    public static let fastDownMs: Int64 = 20_000
    public static let downMs: Int64 = 30_000
    public static let upMs: Int64 = 60_000
    public static let belowForMs: Int64 = 15_000
    private static let farAboveBpm = 10.0
    private static let farBelowBpm = 30.0
    private static let trendBpm = 2.0
    private static let minTolerance = 0.5
    private static let epsilon = 1e-6

    private let machine: InclinationRange
    public var range: HeartRange
    public private(set) var isOn = false
    public private(set) var status = InclineStatus.off
    public private(set) var offReason: InclineOff?

    private var heart = HeartHistory()
    private var doubt = HeartDoubt()
    private var turnedOnMs: Int64 = 0
    private var lastChangeMs: Int64?

    /// Since when the mean is below the range, without a break.
    private var belowMs: Int64?
    private var commanded: Double?
    private var commandedMs: Int64 = 0

    /// The incline found once settled after turning on, until the first command.
    private var found: Double?
    private var pending = false
    private var held = false

    private let increment: Double

    /// 1 %, rounded to a multiple of the machine's increment.
    private let step: Double

    public init(machine: InclinationRange, range: HeartRange) {
        self.machine = machine
        self.range = range
        increment = machine.incrementPercent
        step = machine.incrementPercent > 0
            ? max(1, nearest(1.0 / machine.incrementPercent)) * machine.incrementPercent
            : 0
    }

    public func turnOn(_ atMs: Int64) {
        isOn = true
        status = .holding
        offReason = nil
        heart.clear()
        doubt.clear()
        turnedOnMs = atMs
        lastChangeMs = nil
        belowMs = nil
        commanded = nil
        found = nil
        pending = false
        held = false
    }

    /// Sends nothing: the incline stays where it is.
    public func turnOff(_ reason: InclineOff? = nil) {
        if !isOn { return }
        isOn = false
        status = .off
        offReason = reason
        pending = false
    }

    public func commandResult(_ accepted: Bool) {
        if !isOn { return }
        pending = false
        if !accepted { turnOff(.commandFailed) }
    }

    /// The incline to set now, or nil.
    public func tick(_ input: InclineInput) -> Double? {
        if !isOn { return nil }
        if changedByHand(input) {
            turnOff(.manualChange)
            return nil
        }
        let still = input.speedMps.map { $0 < BeltWatcher.movingMps } ?? true
        if still { doubt.clear() } else { doubt.feed(input) }
        if still { return hold(.beltStill) }
        guard let bpm = input.bpm else { return hold(.waitingHeartRate) }
        guard let incline = input.inclinePercent, step > 0 else { return hold(.waitingIncline) }
        return decide(input.atMs, bpm: bpm, incline: incline)
    }

    private func changedByHand(_ input: InclineInput) -> Bool {
        guard let reported = input.inclinePercent else { return false }
        let since = commanded == nil ? turnedOnMs : commandedMs
        if input.atMs - since < Self.settleMs { return false }
        let target: Double
        if let commanded {
            target = commanded
        } else if let found {
            target = found
        } else {
            found = reported
            target = reported
        }
        return abs(reported - target) > max(Self.minTolerance, step / 2) + Self.epsilon
    }

    private func hold(_ why: InclineStatus) -> Double? {
        status = why
        held = true
        belowMs = nil
        heart.clear()
        return nil
    }

    private func decide(_ atMs: Int64, bpm: Int, incline: Double) -> Double? {
        if held {
            // The waiting times start again.
            held = false
            lastChangeMs = atMs
        }
        heart.add(atMs, bpm)
        let below = heart.mean(atMs).map { $0 < Double(range.lowBpm) } ?? false
        belowMs = below ? belowMs ?? atMs : nil
        if pending { return nil }
        let lowest = onGrid(max(machine.minPercent, 0), increment) { $0.rounded(.up) }
        let highest = onGrid(min(range.maxInclinePercent, machine.maxPercent), increment) { $0.rounded(.down) }
        let next = highest < lowest ? nil : self.next(atMs, incline: incline, lowest: lowest, highest: highest)
        guard let next else {
            status = doubted(atMs) ?? progress(atMs, incline: incline)
            return nil
        }
        commanded = next
        commandedMs = atMs
        lastChangeMs = atMs
        pending = true
        status = next > incline ? .raising : .lowering
        return next
    }

    /// The rule table.
    private func next(_ atMs: Int64, incline: Double, lowest: Double, highest: Double) -> Double? {
        // When the last value sent was already allowed, an incline above comes from the console or from
        // a motor still on its way: nothing is sent, and the check of the settle time decides.
        let above = incline > highest + Self.epsilon
        if above && commanded.map({ $0 > highest + Self.epsilon }) ?? true { return highest }
        guard let now = heart.mean(atMs) else { return nil }
        if now > Double(range.highBpm) {
            return lower(atMs, now: now, incline: incline, lowest: lowest, highest: highest)
        }
        if now < Double(range.lowBpm) && mayRaise(atMs) { return up(incline, lowest: lowest, highest: highest) }
        return nil
    }

    /// Why the reading does not allow raising although it is below the range, or nil.
    private func doubted(_ atMs: Int64) -> InclineStatus? {
        guard let now = heart.mean(atMs) else { return nil }
        if now >= Double(range.lowBpm) { return nil }
        if doubt.fell { return .heartRateFell }
        if now < Double(range.lowBpm) - Self.farBelowBpm { return .heartRateTooLow }
        return nil
    }

    private func lower(_ atMs: Int64, now: Double, incline: Double, lowest: Double, highest: Double) -> Double? {
        let since = lastChangeMs
        let trend = heart.trend(atMs)
        func passed(_ ms: Int64) -> Bool { since.map { atMs - $0 >= ms } ?? true }
        if now > Double(range.highBpm) + Self.farAboveBpm && passed(Self.fastDownMs) {
            return down(2, incline, lowest: lowest, highest: highest)
        }
        if (trend.map { $0 > -Self.trendBpm } ?? true) && passed(Self.downMs) {
            return down(1, incline, lowest: lowest, highest: highest)
        }
        return nil
    }

    /// Never in doubt or without a trend, and not before the waiting time.
    private func mayRaise(_ atMs: Int64) -> Bool {
        if doubt.easing(atMs) || doubted(atMs) != nil { return false }
        // By then the mean holds only new readings: a sudden fall has shown itself.
        guard let belowMs, atMs - belowMs >= Self.belowForMs else { return false }
        guard let trend = heart.trend(atMs) else { return false }
        return trend < Self.trendBpm && atMs - (lastChangeMs ?? turnedOnMs) >= Self.upMs
    }

    /// Never a value above where the incline is or was last sent.
    private func down(_ steps: Int, _ incline: Double, lowest: Double, highest: Double) -> Double? {
        let base = min(incline, commanded ?? incline)
        let target = max(min(onGrid(base - Double(steps) * step, increment, nearest), highest), lowest)
        return target < base - Self.epsilon ? target : nil
    }

    private func up(_ incline: Double, lowest: Double, highest: Double) -> Double? {
        let target = min(onGrid(incline + step, increment, nearest), highest)
        return target > incline + Self.epsilon && target >= lowest ? target : nil
    }

    private func progress(_ atMs: Int64, incline: Double) -> InclineStatus {
        guard let target = commanded else { return .holding }
        if atMs - commandedMs >= Self.settleMs || abs(target - incline) < Self.epsilon { return .holding }
        return target > incline ? .raising : .lowering
    }
}

private func nearest(_ x: Double) -> Double { ftmsRound(x) }

/// `percent` as a multiple of `increment`, with one or two decimals.
private func onGrid(_ percent: Double, _ increment: Double, _ rounding: (Double) -> Double) -> Double {
    // Without this margin 10.0 / 0.1 could round the wrong way.
    let units = percent / increment
    let whole = abs(units - nearest(units)) < 1e-6 ? nearest(units) : rounding(units)
    return ftmsRound(whole * increment * 100) / 100
}

/// The mean of the last 15 s of readings, and how it compares to the same 30 s before.
private struct HeartHistory {
    private var samples: [(atMs: Int64, bpm: Int)] = []
    private var startedMs: Int64?

    private static let windowMs: Int64 = 15_000
    private static let earlierMs: Int64 = 30_000

    mutating func clear() {
        samples.removeAll()
        startedMs = nil
    }

    mutating func add(_ atMs: Int64, _ bpm: Int) {
        if startedMs == nil { startedMs = atMs }
        samples.append((atMs, bpm))
        while let first = samples.first, first.atMs <= atMs - Self.earlierMs - Self.windowMs { samples.removeFirst() }
    }

    func mean(_ untilMs: Int64) -> Double? {
        let window = samples.filter { $0.atMs > untilMs - Self.windowMs && $0.atMs <= untilMs }
        if window.isEmpty { return nil }
        return Double(window.reduce(0) { $0 + $1.bpm }) / Double(window.count)
    }

    /// Nil without 30 s of history.
    func trend(_ atMs: Int64) -> Double? {
        guard let startedMs, atMs - startedMs >= Self.earlierMs else { return nil }
        guard let now = mean(atMs), let before = mean(atMs - Self.earlierMs) else { return nil }
        return now - before
    }
}
