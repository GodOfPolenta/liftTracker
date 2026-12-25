// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import HealthKit
import LiftTrackerCore
import WatchKit

enum HeartPermission {
    case unavailable
    case notAsked
    /// Saving workouts was refused.
    case denied
    /// Answered. HealthKit never says whether reading was refused.
    case asked
}

/// The workout session of HealthKit: keeps the app running with the wrist down and gives the heart rate.
@MainActor
final class HealthSession: NSObject, WatchSessioning {
    var onStarted: ((Int64) -> Void)?
    var onFailed: (() -> Void)?
    /// bpm and the time it was measured (Unix time, ms).
    var onReading: ((Double, Int64) -> Void)?

    private static let workoutKey = "session_workout"
    private static let savedAfter: TimeInterval = 5 * 60
    private static let longestSaved: TimeInterval = 4 * 60 * 60
    /// A session opened for the phone waits this long for its workout.
    private static let unboundSeconds: UInt64 = 60

    private let store = HKHealthStore()
    private let log: EventLogging

    /// Grows with every start and end: what is left of an earlier one is ignored.
    private var token = 0
    private var wanted = false
    /// Nil while opened for the phone and the workout is not there yet.
    private var workoutId: String?
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?
    private var startedAt: Date?
    private var query: HKQuery?
    private var ending: Task<Void, Never>?
    private var asking: Task<Void, Never>?

    private var sharedTypes: Set<HKSampleType> { [HKObjectType.workoutType()] }
    private var readTypes: Set<HKObjectType> { [HKQuantityType(.heartRate)] }

    init(log: EventLogging) {
        self.log = log
        super.init()
    }

    var permission: HeartPermission {
        guard HKHealthStore.isHealthDataAvailable() else { return .unavailable }
        switch store.authorizationStatus(for: HKObjectType.workoutType()) {
        case .notDetermined: return .notAsked
        case .sharingDenied: return .denied
        default: return .asked
        }
    }

    /// Asks once, with the app in front. True when it asked now.
    @discardableResult
    func requestAuthorizationIfNeeded() async -> Bool {
        if let asking {
            await asking.value
            return true
        }
        guard HKHealthStore.isHealthDataAvailable(), WKApplication.shared().applicationState == .active,
              permission == .notAsked else { return false }
        let task = Task {
            do {
                try await store.requestAuthorization(toShare: sharedTypes, read: readTypes)
            } catch {
                log.error(where: "healthkit", message: error.localizedDescription)
            }
        }
        asking = task
        await task.value
        asking = nil
        return true
    }

    // MARK: WatchSessioning

    func begin(_ workoutId: String) {
        if wanted && self.workoutId == nil {
            bind(workoutId)
            if let startedAt { report(startedAt) }
            return
        }
        launch(workoutId)
    }

    func end(save: Bool) {
        close(save: save)
        UserDefaults.standard.removeObject(forKey: Self.workoutKey)
    }

    /// The phone opened the app: the session has to start at once, the workout follows.
    func prestart() {
        guard !wanted else { return }
        launch(nil)
        let opened = token
        Task {
            try? await Task.sleep(nanoseconds: Self.unboundSeconds * 1_000_000_000)
            if token == opened && workoutId == nil { close(save: false) }
        }
    }

    /// After a kill: a session nobody asked for is ended. A wanted one is taken over when it opens.
    func endUnusedRecoveredSession() {
        guard !wanted else { return }
        Task {
            guard let old = await recovered(), !wanted else { return }
            await finish(old, old.associatedWorkoutBuilder(), save: isWorthSaving(old.startDate))
        }
    }

    // MARK: Opening and closing

    private func launch(_ id: String?) {
        token += 1
        wanted = true
        workoutId = nil
        if let id { bind(id) }
        let opened = token
        Task { await open(opened) }
    }

    private func bind(_ id: String) {
        workoutId = id
    }

    private func open(_ opened: Int) async {
        await ending?.value
        guard opened == token else { return }
        guard HKHealthStore.isHealthDataAvailable() else { return fail(opened) }
        await requestAuthorizationIfNeeded()
        guard opened == token else { return }
        // Not asked yet (in the background) or refused: the sets work without.
        guard store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else {
            return fail(opened)
        }
        if let old = await recovered() {
            guard opened == token else { return }
            let earlier = UserDefaults.standard.string(forKey: Self.workoutKey)
            let alive = old.state == .running || old.state == .paused
            if alive && (earlier == nil || workoutId == nil || earlier == workoutId) {
                adopt(old)
                return
            }
            await finish(old, old.associatedWorkoutBuilder(), save: isWorthSaving(old.startDate))
            guard opened == token else { return }
        }
        await start(opened)
    }

    private func start(_ opened: Int) async {
        let configuration = HKWorkoutConfiguration()
        configuration.activityType = .traditionalStrengthTraining
        configuration.locationType = .indoor
        do {
            let new = try HKWorkoutSession(healthStore: store, configuration: configuration)
            let collector = new.associatedWorkoutBuilder()
            collector.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: configuration)
            new.delegate = self
            session = new
            builder = collector
            let date = Date()
            new.startActivity(with: date)
            try await collector.beginCollection(at: date)
            guard opened == token else { return }
            started(date)
        } catch {
            log.error(where: "healthkit", message: error.localizedDescription)
            fail(opened)
        }
    }

    private func adopt(_ old: HKWorkoutSession) {
        let collector = old.associatedWorkoutBuilder()
        collector.dataSource = HKLiveWorkoutDataSource(healthStore: store,
                                                       workoutConfiguration: old.workoutConfiguration)
        old.delegate = self
        session = old
        builder = collector
        started(old.startDate ?? collector.startDate ?? Date())
    }

    private func started(_ date: Date) {
        startedAt = date
        if workoutId != nil { report(date) }
    }

    /// The workout is known and the session runs.
    private func report(_ start: Date) {
        UserDefaults.standard.set(workoutId, forKey: Self.workoutKey)
        onStarted?(Self.milliseconds(start))
        follow(from: start)
    }

    private func fail(_ opened: Int) {
        guard opened == token else { return }
        let bound = workoutId != nil
        close(save: isWorthSaving(startedAt))
        if bound { onFailed?() }
    }

    private func close(save: Bool) {
        token += 1
        wanted = false
        workoutId = nil
        startedAt = nil
        if let query { store.stop(query) }
        query = nil
        guard let old = session, let collector = builder else { return }
        session = nil
        builder = nil
        let previous = ending
        ending = Task {
            await previous?.value
            await finish(old, collector, save: save)
        }
    }

    private func finish(_ old: HKWorkoutSession, _ collector: HKLiveWorkoutBuilder, save: Bool) async {
        old.delegate = nil
        old.end()
        guard save else {
            collector.discardWorkout()
            return
        }
        do {
            try await collector.endCollection(at: Date())
            _ = try await collector.finishWorkout()
        } catch {
            log.error(where: "healthkit", message: error.localizedDescription)
            collector.discardWorkout()
        }
    }

    private func isWorthSaving(_ start: Date?) -> Bool {
        guard let start else { return false }
        let length = Date().timeIntervalSince(start)
        return length >= Self.savedAfter && length <= Self.longestSaved
    }

    private func recovered() async -> HKWorkoutSession? {
        await withCheckedContinuation { continuation in
            store.recoverActiveWorkoutSession { @Sendable session, _ in
                continuation.resume(returning: session)
            }
        }
    }

    // MARK: Heart rate

    /// Every heart rate sample from `start` on, each one once and with its own time.
    private func follow(from start: Date) {
        if let query { store.stop(query) }
        let opened = token
        let handler: @Sendable (HKAnchoredObjectQuery, [HKSample]?, [HKDeletedObject]?, HKQueryAnchor?, Error?) -> Void
        handler = { [weak self] _, samples, _, _, error in
            let unit = HKUnit.count().unitDivided(by: .minute())
            let readings = (samples ?? [])
                .compactMap { $0 as? HKQuantitySample }
                .sorted { $0.endDate < $1.endDate }
                .map { ($0.quantity.doubleValue(for: unit), HealthSession.milliseconds($0.endDate)) }
            let message = error?.localizedDescription
            Task { @MainActor in self?.deliver(readings, error: message, token: opened) }
        }
        let new = HKAnchoredObjectQuery(
            type: HKQuantityType(.heartRate),
            predicate: HKQuery.predicateForSamples(withStart: start, end: nil, options: .strictStartDate),
            anchor: nil,
            limit: HKObjectQueryNoLimit,
            resultsHandler: handler
        )
        new.updateHandler = handler
        query = new
        store.execute(new)
    }

    private func deliver(_ readings: [(Double, Int64)], error: String?, token opened: Int) {
        guard opened == token else { return }
        if let error { log.error(where: "healthkit", message: error) }
        readings.forEach { onReading?($0.0, $0.1) }
    }

    private nonisolated static func milliseconds(_ date: Date) -> Int64 {
        Int64(date.timeIntervalSince1970 * 1000)
    }

    /// The system ended or broke the session in use.
    private func lost(_ which: ObjectIdentifier, message: String) {
        guard let session, ObjectIdentifier(session) == which else { return }
        log.error(where: "healthkit", message: message)
        fail(token)
    }
}

extension HealthSession: HKWorkoutSessionDelegate {
    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
                                    from fromState: HKWorkoutSessionState, date: Date) {
        guard toState == .ended || toState == .stopped else { return }
        let which = ObjectIdentifier(workoutSession)
        Task { @MainActor in self.lost(which, message: "session ended by the system") }
    }

    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        let which = ObjectIdentifier(workoutSession)
        let message = error.localizedDescription
        Task { @MainActor in self.lost(which, message: message) }
    }
}
