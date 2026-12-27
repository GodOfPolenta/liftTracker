// SPDX-License-Identifier: AGPL-3.0-or-later

/// The latest values of the machine with their age, and its last few notifications.
public struct TreadmillFeed {
    private static let freshMs: Int64 = 5_000
    private static let keptMs: Int64 = 10_000
    private static let movingCadence = 1.0
    private static let movingPowerW = 5

    private var lastSpeed: (atMs: Int64, value: Double)?
    private var lastIncline: (atMs: Int64, value: Double)?
    private var lastCadence: (atMs: Int64, value: Double)?
    private var lastPower: (atMs: Int64, value: Int)?
    private var heart = FreshHeartRate()
    private var recent: [(atMs: Int64, data: MachineData)] = []

    public init() {}

    public mutating func clear() {
        lastSpeed = nil
        lastIncline = nil
        lastCadence = nil
        lastPower = nil
        heart.clear()
        recent.removeAll()
    }

    public mutating func add(_ atMs: Int64, _ data: MachineData) {
        let reading = MachineReading.of(atMs, data)
        if let value = reading.speedMps { lastSpeed = (atMs, value) }
        if let value = reading.inclinePercent { lastIncline = (atMs, value) }
        if let value = reading.cadencePerMin { lastCadence = (atMs, value) }
        if let value = reading.powerW { lastPower = (atMs, value) }
        // Nil for a field the machine left out here; 0 and "not available" end the reading.
        if data.heartRateBpm != nil { heart.set(reading.heartRateBpm, atMs: atMs) }
        recent.append((atMs, data))
        while let first = recent.first, first.atMs < atMs - Self.keptMs { recent.removeFirst() }
    }

    /// Nil when not known. A belt last reported still stays still; a moving one that is no
    /// longer reported is unknown.
    public func speed(_ nowMs: Int64) -> Double? {
        guard let last = lastSpeed else { return nil }
        return nowMs - last.atMs <= Self.freshMs || last.value < BeltWatcher.movingMps ? last.value : nil
    }

    /// The speed of the last few seconds only, also of a still belt.
    public func freshSpeed(_ nowMs: Int64) -> Double? { fresh(lastSpeed, nowMs) }

    /// Whether the person moves on a machine other than a treadmill, as a speed for `BeltWatcher`:
    /// 1 moving, 0 still, nil unknown. A machine last seen still stays still.
    public func motion(_ nowMs: Int64) -> Double? {
        // For each value the machine has sent: when, and whether it says that the person moves.
        let seen: [(atMs: Int64, moves: Bool)] = [
            lastSpeed.map { ($0.atMs, $0.value >= BeltWatcher.movingMps) },
            lastCadence.map { ($0.atMs, $0.value >= Self.movingCadence) },
            lastPower.map { ($0.atMs, $0.value >= Self.movingPowerW) },
        ].compactMap { $0 }
        let fresh = seen.filter { nowMs - $0.atMs <= Self.freshMs }
        if fresh.contains(where: \.moves) { return 1 }
        if !fresh.isEmpty { return 0 }
        return seen.isEmpty || seen.contains(where: \.moves) ? nil : 0
    }

    public func incline(_ nowMs: Int64) -> Double? { fresh(lastIncline, nowMs) }

    public func heartRate(_ nowMs: Int64) -> Int? { heart.get(nowMs) }

    public func since(_ atMs: Int64) -> [(atMs: Int64, data: MachineData)] { recent.filter { $0.atMs >= atMs } }

    private func fresh(_ last: (atMs: Int64, value: Double)?, _ nowMs: Int64) -> Double? {
        guard let last, nowMs - last.atMs <= Self.freshMs else { return nil }
        return last.value
    }
}
