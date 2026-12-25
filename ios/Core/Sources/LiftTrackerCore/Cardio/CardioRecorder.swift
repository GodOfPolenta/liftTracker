// SPDX-License-Identifier: AGPL-3.0-or-later

/// What the treadmill reported at `atMs` milliseconds after the start of the session.
public struct TreadmillReading: Equatable, Sendable {
    public var atMs: Int64
    public var speedMps: Double?
    public var inclinePercent: Double?
    public var totalDistanceM: Int?
    public var heartRateBpm: Int?
    public var totalEnergyKcal: Int?

    public init(
        atMs: Int64,
        speedMps: Double? = nil,
        inclinePercent: Double? = nil,
        totalDistanceM: Int? = nil,
        heartRateBpm: Int? = nil,
        totalEnergyKcal: Int? = nil
    ) {
        self.atMs = atMs
        self.speedMps = speedMps
        self.inclinePercent = inclinePercent
        self.totalDistanceM = totalDistanceM
        self.heartRateBpm = heartRateBpm
        self.totalEnergyKcal = totalEnergyKcal
    }

    public var isEmpty: Bool {
        speedMps == nil && inclinePercent == nil && totalDistanceM == nil && heartRateBpm == nil
            && totalEnergyKcal == nil
    }

    /// Leaves out the values FTMS uses for "not available", and a heart rate of 0 for "no contact".
    public static func of(_ atMs: Int64, _ data: TreadmillData) -> TreadmillReading {
        TreadmillReading(
            atMs: atMs,
            speedMps: data.speedMps,
            inclinePercent: data.inclinationPercent.flatMap { abs($0) <= 100 ? $0 : nil },
            totalDistanceM: data.totalDistanceM.flatMap { $0 != 0xFFFFFF ? $0 : nil },
            heartRateBpm: data.heartRateBpm.flatMap { $0 > 0 && $0 != 0xFF ? $0 : nil },
            totalEnergyKcal: data.totalEnergyKcal.flatMap { $0 != 0xFFFF ? $0 : nil }
        )
    }
}

/// Follows a counter of the machine from its first value. A value lower than the previous one
/// means the machine started counting again from zero.
private struct Counter {
    private var last: Int?
    private(set) var total: Int?

    mutating func add(_ value: Int) {
        var more = 0
        if let previous = last { more = value >= previous ? value - previous : value }
        total = (total ?? 0) + more
        last = value
    }
}

private struct Mean {
    private var sum = 0.0
    private var count = 0

    mutating func add(_ value: Double?) {
        guard let value else { return }
        sum += value
        count += 1
    }

    var value: Double? { count == 0 ? nil : sum / Double(count) }
}

private struct Window {
    let index: Int64
    var speed = Mean()
    var incline = Mean()
    var heartRate = Mean()
    var machineDistanceM: Int?

    /// Integrated from the speed up to the last reading of the window.
    var integratedM = 0.0
}

/// Something the recorder was given, kept so that a session can be cut at an earlier end.
private enum Entry {
    case machine(TreadmillReading)
    case heart(atMs: Int64, bpm: Int, source: HeartSource)

    var atMs: Int64 {
        switch self {
        case let .machine(reading): reading.atMs
        case let .heart(atMs, _, _): atMs
        }
    }
}

/// Turns readings into the sample rows and the summary of a cardio session. Readings must come
/// in time order.
public final class CardioRecorder {
    public static let windowS: Int64 = 5
    public static let maxRows = 20_000
    private static let maxEntries = 250_000
    private static let maxGapMs: Int64 = 10_000

    private var entries: [Entry] = []
    private var heartReadings: [HeartSource: Int] = [:]
    private var windows: [Window] = []
    private var distance = Counter()
    private var energy = Counter()
    private var integratedM = 0.0
    private var lastSpeed: (atMs: Int64, speed: Double)?

    public init() {}

    /// The source that gave most of the heart rate readings, nil without any.
    public var heartSource: HeartSource? {
        HeartSource.allCases
            .filter { heartReadings[$0] != nil }
            .max { heartReadings[$0, default: 0] < heartReadings[$1, default: 0] }
    }

    /// Time of the last reading of the machine, nil before the first one.
    public private(set) var lastReadingMs: Int64?

    /// Metres since the start: the machine's count, else integrated from the speed.
    public var distanceM: Double? {
        if let total = distance.total { return Double(total) }
        return lastSpeed != nil ? integratedM : nil
    }

    /// A heart rate inside `reading` counts as the machine's own.
    public func add(_ reading: TreadmillReading) {
        if reading.isEmpty { return }
        keep(.machine(reading))
        if reading.heartRateBpm != nil { countHeart(.machine) }
        lastReadingMs = max(reading.atMs, lastReadingMs ?? 0)
        if let kcal = reading.totalEnergyKcal { energy.add(kcal) }
        if let metres = reading.totalDistanceM { distance.add(metres) }
        integrate(reading)
        guard let i = windowFor(reading.atMs) else { return }
        windows[i].speed.add(reading.speedMps)
        windows[i].incline.add(reading.inclinePercent)
        windows[i].heartRate.add(reading.heartRateBpm.map(Double.init))
        if reading.totalDistanceM != nil { windows[i].machineDistanceM = distance.total }
        windows[i].integratedM = integratedM
    }

    /// A heart rate from outside the treadmill data; it does not move `lastReadingMs`.
    public func addHeartRate(_ atMs: Int64, _ bpm: Int, _ source: HeartSource) {
        keep(.heart(atMs: atMs, bpm: bpm, source: source))
        guard let i = windowFor(atMs) else { return }
        windows[i].heartRate.add(Double(bpm))
        countHeart(source)
    }

    /// The same session ending at `endMs`: what came later is left out of rows and totals.
    public func upTo(_ endMs: Int64) -> CardioRecorder {
        let cut = CardioRecorder()
        for entry in entries where entry.atMs <= endMs {
            switch entry {
            case let .machine(reading): cut.add(reading)
            case let .heart(atMs, bpm, source): cut.addHeartRate(atMs, bpm, source)
            }
        }
        return cut
    }

    private func keep(_ entry: Entry) {
        if entries.count < Self.maxEntries { entries.append(entry) }
    }

    private func countHeart(_ source: HeartSource) {
        heartReadings[source, default: 0] += 1
    }

    public func samples() -> [CardioSample] {
        windows.map { window in
            CardioSample(
                tS: Int(window.index * Self.windowS),
                speedMps: window.speed.value.map { rounded($0, 1000) },
                inclinePercent: window.incline.value.map { rounded($0, 10) },
                distanceM: window.machineDistanceM.map(Double.init),
                hrBpm: window.heartRate.value.map { rounded($0, 10) }
            )
        }
    }

    /// Computed from the sample rows; only the distance total and the energy come from the counters.
    public func summary(_ durationS: Int64) -> CardioSummary {
        let rows = samples()
        let speeds = rows.compactMap(\.speedMps)
        let inclines = rows.compactMap(\.inclinePercent)
        let heartRates = rows.compactMap(\.hrBpm)
        return CardioSummary(
            durationS: durationS,
            distanceM: distanceM.map { rounded($0, 10) },
            // Over moving time only.
            avgSpeedMps: mean(speeds.filter { $0 > 0 }).map { rounded($0, 1000) },
            maxSpeedMps: speeds.max(),
            avgInclinePercent: mean(inclines).map { rounded($0, 10) },
            elevationGainM: elevationGain(rows).map { rounded($0, 10) },
            avgHrBpm: mean(heartRates).map { rounded($0, 10) },
            maxHrBpm: heartRates.max(),
            energyKcal: energy.total
        )
    }

    private func elevationGain(_ rows: [CardioSample]) -> Double? {
        if distanceM == nil || rows.allSatisfy({ $0.inclinePercent == nil }) { return nil }
        let fromMachine = distance.total != nil
        var previous = 0.0
        var gain = 0.0
        for (i, row) in rows.enumerated() {
            let travelled = fromMachine ? row.distanceM ?? previous : windows[i].integratedM
            let incline = row.inclinePercent ?? 0
            if incline > 0 { gain += (travelled - previous) * incline / 100 }
            previous = travelled
        }
        return gain
    }

    private func integrate(_ reading: TreadmillReading) {
        guard let speed = reading.speedMps else { return }
        if let last = lastSpeed {
            // Nothing is assumed about a gap longer than this (a dropped link).
            let elapsed = min(max(reading.atMs - last.atMs, 0), Self.maxGapMs)
            integratedM += last.speed * Double(elapsed) / 1000
        }
        lastSpeed = (reading.atMs, speed)
    }

    /// The index of the window of `atMs`, nil when the session is full.
    private func windowFor(_ atMs: Int64) -> Int? {
        let index = max(atMs, 0) / (Self.windowS * 1000)
        if let current = windows.last, index <= current.index { return windows.count - 1 }
        if windows.count >= Self.maxRows { return nil }
        windows.append(Window(index: index))
        return windows.count - 1
    }
}

private func mean(_ values: [Double]) -> Double? {
    values.isEmpty ? nil : values.reduce(0, +) / Double(values.count)
}

private func rounded(_ value: Double, _ factor: Double) -> Double { ftmsRound(value * factor) / factor }
