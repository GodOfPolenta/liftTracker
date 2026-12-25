// SPDX-License-Identifier: AGPL-3.0-or-later

public struct RememberedTreadmill: Equatable, Sendable {
    public let id: String
    public let name: String?

    public init(id: String, name: String?) {
        self.id = id
        self.name = name
    }
}

/// The last treadmill connected to and the last heart rate range set.
public final class TreadmillMemory {
    private let values: KeyValues

    public init(_ values: KeyValues) { self.values = values }

    public var treadmill: RememberedTreadmill? {
        get { values.string("treadmill_id").map { RememberedTreadmill(id: $0, name: values.string("treadmill_name")) } }
        set {
            values.set("treadmill_id", newValue?.id)
            values.set("treadmill_name", newValue?.name)
        }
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
