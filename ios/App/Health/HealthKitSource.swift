// SPDX-License-Identifier: AGPL-3.0-or-later
import HealthKit
import LiftTrackerCore

/// Reads HealthKit. Every call fails quietly where there is no health data or the app is not signed for it.
final class HealthKitSource: HealthSource, @unchecked Sendable {
    private static let pageSize = 500
    private static let distances: [HKQuantityTypeIdentifier] = [
        .distanceWalkingRunning, .distanceCycling, .distanceSwimming, .distanceDownhillSnowSports,
        .distanceWheelchair,
    ]

    private let store = HKHealthStore()

    /// What the records are made of, and the totals of a workout.
    private var readTypes: Set<HKObjectType> {
        var types = Set<HKObjectType>(HealthKitMapping.identifiers.compactMap(Self.sampleType))
        for identifier in Self.distances + [.basalEnergyBurned] {
            if let type = HKObjectType.quantityType(forIdentifier: identifier) { types.insert(type) }
        }
        return types
    }

    var hasHealthData: Bool { HKHealthStore.isHealthDataAvailable() }

    /// Whether the user has been asked. HealthKit never says what was allowed.
    func wasAsked() async -> Bool {
        guard hasHealthData else { return false }
        let status = try? await store.statusForAuthorizationRequest(toShare: [], read: readTypes)
        return status == .unnecessary
    }

    /// Fails, without a crash, when the app is not signed for HealthKit.
    func requestAccess() async throws {
        try await store.requestAuthorization(toShare: [], read: readTypes)
    }

    func isAvailable() async -> Bool { await wasAsked() }

    func types() async -> [String] { HealthKitMapping.identifiers }

    func page(type: String, anchor: String?, since: Date) async throws -> HealthPage {
        guard let sampleType = Self.sampleType(type) else { return HealthPage() }
        var old: HKQueryAnchor?
        if let anchor {
            guard let data = Data(base64Encoded: anchor),
                  let decoded = try? NSKeyedUnarchiver.unarchivedObject(ofClass: HKQueryAnchor.self, from: data)
            else { throw HealthSourceError.anchorInvalid }
            old = decoded
        }
        let predicate = HKQuery.predicateForSamples(withStart: since, end: nil, options: .strictStartDate)
        return try await withCheckedThrowingContinuation { continuation in
            let query = HKAnchoredObjectQuery(
                type: sampleType, predicate: predicate, anchor: old, limit: Self.pageSize
            ) { _, added, deleted, next, error in
                if let error {
                    continuation.resume(throwing: error)
                    return
                }
                let added = added ?? []
                let deleted = deleted ?? []
                let archived = next.flatMap {
                    try? NSKeyedArchiver.archivedData(withRootObject: $0, requiringSecureCoding: true)
                }
                continuation.resume(returning: HealthPage(
                    samples: added.filter { !Self.isOwn($0) }.compactMap { Self.sample(type, $0) },
                    deletedIds: deleted.map(\.uuid.uuidString),
                    anchor: archived?.base64EncodedString(),
                    hasMore: added.count + deleted.count >= Self.pageSize))
            }
            store.execute(query)
        }
    }

    private static func sampleType(_ identifier: String) -> HKSampleType? {
        switch identifier {
        case HealthKitMapping.sleepIdentifier: HKObjectType.categoryType(forIdentifier: .sleepAnalysis)
        case HealthKitMapping.workoutIdentifier: HKObjectType.workoutType()
        default: HKObjectType.quantityType(forIdentifier: HKQuantityTypeIdentifier(rawValue: identifier))
        }
    }

    /// Written by this app or its watch app.
    private static func isOwn(_ sample: HKSample) -> Bool {
        let source = sample.sourceRevision.source
        if source == HKSource.default() { return true }
        guard let own = Bundle.main.bundleIdentifier else { return false }
        return source.bundleIdentifier.hasPrefix(own)
    }

    private static func sample(_ type: String, _ sample: HKSample) -> HealthSample? {
        let value: HealthSample.Value
        if let quantity = sample as? HKQuantitySample {
            guard let mapping = HealthKitMapping.quantity(for: type) else { return nil }
            let unit = HKUnit(from: mapping.unit)
            guard quantity.quantity.is(compatibleWith: unit) else { return nil }
            value = .quantity(quantity.quantity.doubleValue(for: unit))
        } else if let category = sample as? HKCategorySample {
            value = .sleep(category.value)
        } else if let workout = sample as? HKWorkout {
            value = .workout(values(workout))
        } else {
            return nil
        }
        let zone = (sample.metadata?[HKMetadataKeyTimeZone] as? String).flatMap { TimeZone(identifier: $0) }
        return HealthSample(
            id: sample.uuid.uuidString, start: sample.startDate, end: sample.endDate,
            utcOffsetSeconds: (zone ?? TimeZone.current).secondsFromGMT(for: sample.startDate),
            source: sample.sourceRevision.source.bundleIdentifier, value: value)
    }

    private static func values(_ workout: HKWorkout) -> HealthWorkoutValues {
        func total(_ identifier: HKQuantityTypeIdentifier, _ unit: HKUnit) -> Double? {
            guard let type = HKObjectType.quantityType(forIdentifier: identifier) else { return nil }
            return workout.statistics(for: type)?.sumQuantity()?.doubleValue(for: unit)
        }
        func noted(_ key: String, _ unit: HKUnit) -> Double? {
            guard let quantity = workout.metadata?[key] as? HKQuantity, quantity.is(compatibleWith: unit)
            else { return nil }
            return quantity.doubleValue(for: unit)
        }
        let active = total(.activeEnergyBurned, .kilocalorie())
        let basal = total(.basalEnergyBurned, .kilocalorie())
        let swimming = workout.metadata?[HKMetadataKeySwimmingLocationType] as? Int
        return HealthWorkoutValues(
            activityType: Int(workout.workoutActivityType.rawValue),
            indoor: workout.metadata?[HKMetadataKeyIndoorWorkout] as? Bool,
            openWater: swimming.map { $0 == HKWorkoutSwimmingLocationType.openWater.rawValue },
            title: workout.metadata?[HKMetadataKeyWorkoutBrandName] as? String,
            distanceM: distances.compactMap { total($0, .meter()) }.first,
            activeKcal: active,
            totalKcal: active.flatMap { value in basal.map { value + $0 } },
            elevationGainM: noted(HKMetadataKeyElevationAscended, .meter()),
            maxSpeedMps: noted(HKMetadataKeyMaximumSpeed, HKUnit.meter().unitDivided(by: .second())),
            steps: total(.stepCount, .count()).map { Int($0.rounded()) })
    }
}
