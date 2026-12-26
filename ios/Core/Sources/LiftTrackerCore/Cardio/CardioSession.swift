// SPDX-License-Identifier: AGPL-3.0-or-later

/// One row every `CardioRecorder.windowS` seconds (docs/data-model.md, "Cardio session").
public struct CardioSample: Equatable, Sendable {
    public var tS: Int
    public var speedMps: Double?
    public var inclinePercent: Double?
    /// Metres since the start of the session, as counted by the machine; nil when it sends no distance.
    public var distanceM: Double?
    public var hrBpm: Double?

    public init(tS: Int, speedMps: Double?, inclinePercent: Double?, distanceM: Double?, hrBpm: Double?) {
        self.tS = tS
        self.speedMps = speedMps
        self.inclinePercent = inclinePercent
        self.distanceM = distanceM
        self.hrBpm = hrBpm
    }
}

public struct CardioSummary: Equatable, Sendable {
    public var durationS: Int64
    public var distanceM: Double?
    public var avgSpeedMps: Double?
    public var maxSpeedMps: Double?
    public var avgInclinePercent: Double?
    public var elevationGainM: Double?
    public var avgHrBpm: Double?
    public var maxHrBpm: Double?
    public var energyKcal: Int?

    public init(
        durationS: Int64,
        distanceM: Double? = nil,
        avgSpeedMps: Double? = nil,
        maxSpeedMps: Double? = nil,
        avgInclinePercent: Double? = nil,
        elevationGainM: Double? = nil,
        avgHrBpm: Double? = nil,
        maxHrBpm: Double? = nil,
        energyKcal: Int? = nil
    ) {
        self.durationS = durationS
        self.distanceM = distanceM
        self.avgSpeedMps = avgSpeedMps
        self.maxSpeedMps = maxSpeedMps
        self.avgInclinePercent = avgInclinePercent
        self.elevationGainM = elevationGainM
        self.avgHrBpm = avgHrBpm
        self.maxHrBpm = maxHrBpm
        self.energyKcal = energyKcal
    }
}

/// A finished treadmill session. Instants are Unix time in milliseconds.
public struct CardioSession: Sendable {
    public var id: String
    public var name: String
    public var startedAtMs: Int64
    public var endedAtMs: Int64
    public var timeZone: String
    public var machine: String?
    public var summary: CardioSummary
    public var samples: [CardioSample]
    public var updatedAtMs: Int64
    public var hrSource: HeartSource?
    /// The range held with the incline, the last one used; nil when it never was.
    public var hrTarget: HeartRange?

    public init(
        id: String,
        name: String,
        startedAtMs: Int64,
        endedAtMs: Int64,
        timeZone: String,
        machine: String?,
        summary: CardioSummary,
        samples: [CardioSample],
        updatedAtMs: Int64,
        hrSource: HeartSource? = nil,
        hrTarget: HeartRange? = nil
    ) {
        self.id = id
        self.name = name
        self.startedAtMs = startedAtMs
        self.endedAtMs = endedAtMs
        self.timeZone = timeZone
        self.machine = machine
        self.summary = summary
        self.samples = samples
        self.updatedAtMs = updatedAtMs
        self.hrSource = hrSource
        self.hrTarget = hrTarget
    }
}
