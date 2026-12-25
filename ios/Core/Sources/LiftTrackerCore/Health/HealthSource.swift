// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// What an `HKWorkout` holds, in SI units and kcal.
public struct HealthWorkoutValues: Equatable, Sendable {
    /// `HKWorkoutActivityType.rawValue`.
    public var activityType: Int
    public var indoor: Bool?
    /// Swimming location of the metadata.
    public var openWater: Bool?
    public var title: String?
    public var distanceM: Double?
    public var activeKcal: Double?
    public var totalKcal: Double?
    public var elevationGainM: Double?
    public var maxSpeedMps: Double?
    public var steps: Int?

    public init(
        activityType: Int,
        indoor: Bool? = nil,
        openWater: Bool? = nil,
        title: String? = nil,
        distanceM: Double? = nil,
        activeKcal: Double? = nil,
        totalKcal: Double? = nil,
        elevationGainM: Double? = nil,
        maxSpeedMps: Double? = nil,
        steps: Int? = nil
    ) {
        self.activityType = activityType
        self.indoor = indoor
        self.openWater = openWater
        self.title = title
        self.distanceM = distanceM
        self.activeKcal = activeKcal
        self.totalKcal = totalKcal
        self.elevationGainM = elevationGainM
        self.maxSpeedMps = maxSpeedMps
        self.steps = steps
    }
}

/// One `HKSample` as plain values.
public struct HealthSample: Equatable, Sendable {
    public enum Value: Equatable, Sendable {
        /// In the unit of `HealthKitQuantity`.
        case quantity(Double)
        /// `HKCategorySample.value` of sleep analysis.
        case sleep(Int)
        case workout(HealthWorkoutValues)
    }

    /// `uuid.uuidString`, the same text that deletions give.
    public var id: String
    public var start: Date
    public var end: Date
    /// Offset from UTC where the sample was taken: its time zone metadata, else the phone's at that date.
    public var utcOffsetSeconds: Int
    /// Bundle identifier of the source.
    public var source: String?
    public var value: Value

    public init(id: String, start: Date, end: Date, utcOffsetSeconds: Int, source: String?, value: Value) {
        self.id = id
        self.start = start
        self.end = end
        self.utcOffsetSeconds = utcOffsetSeconds
        self.source = source
        self.value = value
    }
}

/// One answer of an anchored query.
public struct HealthPage: Sendable {
    public var samples: [HealthSample]
    public var deletedIds: [String]
    /// The new anchor as text (the archived `HKQueryAnchor`).
    public var anchor: String?
    public var hasMore: Bool

    public init(samples: [HealthSample] = [], deletedIds: [String] = [], anchor: String? = nil, hasMore: Bool = false) {
        self.samples = samples
        self.deletedIds = deletedIds
        self.anchor = anchor
        self.hasMore = hasMore
    }
}

public enum HealthSourceError: Error {
    /// The stored anchor can no longer be used: the type is read from the start.
    case anchorInvalid
}

/// The phone's health store, as far as the sync needs it.
public protocol HealthSource: Sendable {
    /// False where there is no health data, or the app is not signed for it.
    func isAvailable() async -> Bool

    /// Identifiers of `HealthKitMapping` to read.
    func types() async -> [String]

    /// Samples of `type` added and ids deleted after `anchor`, all of them with a nil anchor. Only samples
    /// that start at or after `since`, not the ones this app wrote, and a limited number per page.
    func page(type: String, anchor: String?, since: Date) async throws -> HealthPage
}
