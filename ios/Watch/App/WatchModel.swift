// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import LiftTrackerCore
import SwiftUI

/// Puts the workout controller of the core together with the watch: phone, session, haptics, notifications, files.
@MainActor
final class WatchModel: ObservableObject {
    static let shared = WatchModel()

    let controller: WatchWorkoutController
    let phone: PhoneLink
    let health: HealthSession
    let testMode: TestMode
    private let alerts: RestAlerts
    private let log: TestModeLog

    /// Grows with every change, so that the screens draw again.
    @Published private(set) var revision = 0
    @Published var showsMore = false {
        didSet { updateScreenOpen() }
    }

    private var active = false
    private var workoutId: String?
    private var screenOn: Bool?

    private init() {
        let testMode = TestModeSetup.make()
        let log = TestModeLog(testMode)
        let phone = PhoneLink(log: log, testMode: testMode)
        let health = HealthSession(log: log)
        let alerts = RestAlerts(log: log)
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        controller = WatchWorkoutController(
            scheduler: SystemScheduler(),
            store: WatchFileStore(folder: support.appendingPathComponent("watch", isDirectory: true)),
            sender: phone,
            buzzer: Haptics(),
            session: health,
            alerting: alerts,
            motion: MotionSensor(testMode: testMode, log: log),
            log: log
        )
        self.testMode = testMode
        self.log = log
        self.phone = phone
        self.health = health
        self.alerts = alerts
        workoutId = controller.state.view?.workout.id
        wire()
        phone.activate()
    }

    private func wire() {
        controller.onChange = { [weak self] in self?.changed() }
        phone.onSnapshot = { [weak self] json, version in self?.controller.receive(snapshot: json, version: version) }
        phone.onRoutines = { [weak self] json in self?.controller.receive(routines: json) }
        phone.onReachability = { [weak self] in self?.controller.reachabilityChanged() }
        health.onStarted = { [weak self] startedAtMs in self?.controller.sessionStarted(startedAtMs: startedAtMs) }
        health.onReading = { [weak self] bpm, atMs in self?.controller.heartReading(bpm: bpm, atMs: atMs) }
        health.onFailed = { [weak self] in
            self?.controller.sessionFailed()
            // Without a session only a notification can tell the end of a rest. While Health is still
            // undecided its question comes first.
            if self?.health.permission != .notAsked { self?.alerts.requestAuthorization() }
        }
    }

    private func changed() {
        revision &+= 1
        let now = controller.state.view?.workout.id
        if workoutId != nil, workoutId != now, testMode.enabled {
            phone.transfer(testMode.files())
        }
        // A new workout: back to its screen.
        if workoutId == nil, now != nil { showsMore = false }
        workoutId = now
    }

    var actions: WorkoutActions {
        WorkoutActions(
            confirm: { [controller] load, reps, setId in controller.confirm(load: load, reps: reps, setId: setId) },
            undo: { [controller] in controller.undo() },
            start: { [controller] setId in controller.start(setId: setId) },
            cancel: { [controller] setId in controller.cancel(setId: setId) },
            turnedReps: { [controller] reps in controller.turned(reps: reps) },
            turnedLoad: { [controller] load in controller.turned(load: load) },
            more: { [weak self] in self?.showsMore = true },
            begin: { [controller] id in controller.begin(from: id) },
            end: { [controller] id in controller.end(workout: id) },
            leaveSaved: { [controller] in controller.leftFront() }
        )
    }

    // MARK: Life of the app

    func scenePhaseChanged(_ phase: ScenePhase) {
        active = phase == .active
        updateScreenOpen()
        if phase == .background { controller.leftFront() }
        guard active else { return }
        controller.becameActive()
        Task {
            // The first time: ask, then try the session again.
            if await health.requestAuthorizationIfNeeded() { controller.becameActive() }
        }
    }

    /// For the test log: the screen is lit and the app is in front.
    func screenChanged(on: Bool) {
        guard on != screenOn else { return }
        screenOn = on
        log.event("screen", [("state", .string(on ? "on" : "off"))])
    }

    private func updateScreenOpen() {
        controller.screenOpen = active && !showsMore
    }

    func openedByPhone() {
        showsMore = false
        health.prestart()
        controller.becameActive()
    }

    func recoverSession() {
        health.endUnusedRecoveredSession()
    }

    // MARK: More

    func setTestMode(_ on: Bool) {
        testMode.setEnabled(on)
        revision &+= 1
    }

    func allowHeartRate() {
        Task {
            if await health.requestAuthorizationIfNeeded() { controller.becameActive() }
            revision &+= 1
        }
    }
}
