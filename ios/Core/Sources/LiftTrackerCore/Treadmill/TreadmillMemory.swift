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
            values.set("low_bpm", String(newValue.lowBpm))
            values.set("high_bpm", String(newValue.highBpm))
            values.set("max_incline_percent", String(newValue.maxInclinePercent))
        }
    }
}
