// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import os
import SwiftUI
import UIKit

/// Manual dependency container: one per process.
@MainActor
final class AppContainer: ObservableObject {
    let router = AppRouter()
    let settings: ServerSettingsStore
    /// The address of the configured server; nil shows the server screen first.
    @Published private(set) var serverURL: String?

    /// The switch and the files of docs/test-mode.md.
    let testMode: TestMode
    /// Writes to the test log while test mode is on.
    let log: TestLogProxy
    let scheduler = SystemScheduler()
    let central = BluetoothCentral()

    private let treadmillValues = DefaultsKeyValues(prefix: "treadmill.")
    lazy var treadmillMemory: TreadmillMemory = TreadmillMemory(treadmillValues)
    lazy var handoff: TreadmillHandoff = TreadmillHandoff(treadmillValues)
    private let cardioStore = CardioFileStore(folder: AppFolders.support.appendingPathComponent("cardio"))

    lazy var rest: RestController = RestController(sink: RestNotifications()) { Int64(Date().timeIntervalSince1970 * 1000) }

    /// The workout in progress on the watch.
    lazy var phone: PhoneLink = PhoneLink(scheduler: scheduler, testMode: testMode, log: log)

    lazy var treadmill: TreadmillRecording = makeTreadmill()
    private lazy var watchSetTicks: WatchSetTicks = WatchSetTicks(recording: treadmill, scheduler: scheduler)

    lazy var cardio: CardioSync = CardioSync(store: cardioStore) { [weak self] in
        self?.settings.config.map { CardioUploader(config: $0) }
    }

    lazy var health: HealthModel = HealthModel(settings: settings, log: log)
    lazy var web: WebHost = WebHost(container: self)

    lazy var treadmillModel: TreadmillModel = {
        let model = TreadmillModel(
            recording: treadmill, cardio: cardio, scheduler: scheduler, memory: treadmillMemory, central: central)
        model.onFilledSet = { [weak self] in self?.router.toRoot() }
        model.onSessionsChanged = { [weak self] in self?.syncCardio() }
        return model
    }()

    init(folder: URL = AppFolders.support) {
        settings = ServerSettingsStore(folder: folder)
        let testMode = TestMode(
            folder: AppFolders.testLog,
            initiallyOn: UserDefaults.standard.bool(forKey: "test_mode"),
            remember: { UserDefaults.standard.set($0, forKey: "test_mode") },
            open: AppContainer.openLog)
        self.testMode = testMode
        log = TestLogProxy(mode: testMode)
        serverURL = settings.config?.url
    }

    #if DEBUG
    /// With settings of its own, so that a demo screen shows an app without a server.
    static func demo() -> AppContainer {
        AppContainer(folder: URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent(UUID().uuidString))
    }
    #endif

    /// What has to run from the start, also in the background.
    func start() {
        central.log = log
        // Takes up what a closed app left behind, and listens to the treadmill's end.
        _ = treadmillModel
        phone.link.onMessage = { [weak self] message in self?.watchSetTicks.receive(message) }
        phone.activate()
        if serverURL != nil { askNotificationPermission() }
    }

    func becameActive() {
        #if DEBUG
        if Demo.screenName != nil { return }
        #endif
        health.sync(onlyIfDue: true)
        syncCardio()
        web.becameActive()
        phone.link.flush()
    }

    func enteredBackground() {
        treadmillModel.enteredBackground()
    }

    /// After the server was saved or removed.
    func serverChanged() {
        let config = settings.config
        if config == nil {
            web.close()
        }
        serverURL = config?.url
        cardio.refresh()
        if config != nil {
            web.open()
            askNotificationPermission()
            syncCardio()
            health.sync(onlyIfDue: true)
        }
    }

    /// Retries the sessions not uploaded yet; does nothing without a server.
    func syncCardio() {
        guard settings.config != nil else { return }
        let task = BackgroundTask("cardio upload")
        cardio.syncPending { task.end() }
    }

    private func askNotificationPermission() {
        #if DEBUG
        if Demo.isActive { return }
        #endif
        Task { await NotificationPermission.request() }
    }

    private func makeTreadmill() -> TreadmillRecording {
        let recording = TreadmillRecording(
            scheduler: scheduler,
            store: cardioStore,
            sources: HeartSources(
                watch: WatchHeartSource(phone: phone),
                strap: BleStrapMonitor(central: central, scheduler: scheduler)),
            memory: treadmillMemory,
            handoff: handoff,
            testLog: { [weak self] in self?.testMode.log },
            outputs: TreadmillOutputs(
                belt: BeltStopNotification(),
                onSaved: { [weak self] forWorkout in
                    self?.cardio.refresh()
                    self?.syncCardio()
                    if forWorkout { self?.web.treadmillChanged() }
                }))
        recording.sessionName = L("treadmill_record_title")
        return recording
    }

    private nonisolated static func openLog(_ folder: URL) -> TestLog {
        let logger = Logger(subsystem: "lifttracker", category: "lifttracker-test")
        let log = TestLog(folder: folder, sink: { line in
            logger.debug("\(String(line.prefix(1000)), privacy: .private)")
        })
        var system = utsname()
        uname(&system)
        let machine = withUnsafeBytes(of: &system.machine) { bytes in
            String(decoding: bytes.prefix { $0 != 0 }, as: UTF8.self)
        }
        let version = ProcessInfo.processInfo.operatingSystemVersion
        log.start(
            version: AppInfo.version, device: machine,
            sdk: "\(version.majorVersion).\(version.minorVersion).\(version.patchVersion)")
        return log
    }
}
