// SPDX-License-Identifier: AGPL-3.0-or-later

public struct RememberedTreadmill: Equatable, Sendable {
    public let id: String
    public let name: String?

    public init(id: String, name: String?) {
        self.id = id
        self.name = name
    }
}

/// The last machine of each kind connected to, what it refused and the last heart rate range set.
public final class TreadmillMemory {
    private let values: KeyValues

    public init(_ values: KeyValues) { self.values = values }

    public var treadmill: RememberedTreadmill? {
        get { machine(.treadmill) }
        set { keep(.treadmill, newValue) }
    }

    /// The kind connected to last.
    public var lastKind: MachineKind { values.string("last_kind").flatMap(MachineKind.init) ?? .treadmill }

    public func machine(_ kind: MachineKind) -> RememberedTreadmill? {
        // The treadmill keys are the ones it has always had.
        values.string("\(kind.rawValue)_id").map {
            RememberedTreadmill(id: $0, name: values.string("\(kind.rawValue)_name"))
        }
    }

    public func connected(_ kind: MachineKind, _ machine: RememberedTreadmill) {
        keep(kind, machine)
        values.set("last_kind", kind.rawValue)
    }

    /// The machine once answered that it does not support setting the resistance.
    public func refusesResistance(_ id: String) -> Bool { values.string("no_resistance_\(id)") != nil }

    public func rememberResistanceRefused(_ id: String) { values.set("no_resistance_\(id)", "1") }

    private func keep(_ kind: MachineKind, _ machine: RememberedTreadmill?) {
        values.set("\(kind.rawValue)_id", machine?.id)
        values.set("\(kind.rawValue)_name", machine?.name)
    }

    public var range: HeartRange {
        get {
            var range = HeartRange()
            let low = values.string("low_bpm").flatMap { Int($0) } ?? range.lowBpm
            let high = values.string("high_bpm").flatMap { Int($0) } ?? range.highBpm
            let stored = values.string("max_incline_percent").flatMap { Double($0) }
            if let incline = stored, incline.isFinite, incline >= 0 {
                range.maxInclinePercent = incline
            }
            return range.withLow(low).withHigh(high)
        }
        set {
            let before = range
            // The highest incline alone does not choose the range.
            if rangeChosen || newValue.lowBpm != before.lowBpm || newValue.highBpm != before.highBpm {
                keepBounds(newValue)
            }
            values.set("max_incline_percent", String(newValue.maxInclinePercent))
        }
    }

    /// The person changed or confirmed the low and high values, which until then are only a starting point, the
    /// same for everybody. Older versions stored them with every change, so those count too.
    public var rangeChosen: Bool { values.string("low_bpm") != nil || values.string("high_bpm") != nil }

    /// The person said the range shown is right for them.
    public func confirmRange() {
        let shown = range
        keepBounds(shown)
        values.set("max_incline_percent", String(shown.maxInclinePercent))
    }

    private func keepBounds(_ range: HeartRange) {
        values.set("low_bpm", String(range.lowBpm))
        values.set("high_bpm", String(range.highBpm))
    }
}
