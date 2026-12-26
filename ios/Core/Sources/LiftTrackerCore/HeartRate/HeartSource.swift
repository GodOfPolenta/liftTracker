// SPDX-License-Identifier: AGPL-3.0-or-later

/// Where a heart rate comes from, in order of priority (docs/treadmill.md).
/// The raw value is `hr_source` in a cardio session.
public enum HeartSource: String, CaseIterable, Sendable {
    case watch, strap, machine
}

public struct HeartRate: Equatable, Sendable {
    public let bpm: Int
    public let source: HeartSource

    public init(bpm: Int, source: HeartSource) {
        self.bpm = bpm
        self.source = source
    }
}

/// The first source with a reading; each argument is nil unless its reading is fresh.
public func chooseHeartRate(watch: Int?, strap: Int?, machine: Int?) -> HeartRate? {
    if let watch { return HeartRate(bpm: watch, source: .watch) }
    if let strap { return HeartRate(bpm: strap, source: .strap) }
    if let machine { return HeartRate(bpm: machine, source: .machine) }
    return nil
}

/// The last reading of one source, forgotten after `HeartRateMeasurement.staleAfterMs`.
public struct FreshHeartRate {
    private var bpm: Int?
    private var atMs: Int64 = 0

    public init() {}

    /// A nil `value` means the source reports that it has no reading.
    public mutating func set(_ value: Int?, atMs: Int64) {
        bpm = value
        self.atMs = atMs
    }

    public mutating func clear() { bpm = nil }

    public func get(_ nowMs: Int64) -> Int? {
        nowMs - atMs < HeartRateMeasurement.staleAfterMs ? bpm : nil
    }
}

/// The strongest of the devices seen, given as id to signal strength; never `excluded`.
public func strongestStrap(_ seen: [String: Int], excluded: String?) -> String? {
    seen.filter { $0.key != excluded }.max { ($0.value, $1.key) < ($1.value, $0.key) }?.key
}
