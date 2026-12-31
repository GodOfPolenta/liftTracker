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
    /// The address of the page shown, the server's or the one inside the app; nil shows the first screen.
    @Published private(set) var pageURL: String?
    /// The second copy of the data of the page inside the app.
    let pageCopy: PageCopy
    /// What a server that is left hands to the page inside the app.
    let pageHand: PageCopy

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

    /// The countdown on the Lock Screen and in the Dynamic Island.
    private let restActivity = RestActivity()
    lazy var rest: RestController = {
        let sink = RestNotifications(activity: restActivity) { [weak self] in
            // The page calls on the main thread.
            MainActor.assumeIsolated {
                guard let phone = self?.phone else { return false }
                return phone.enabled && phone.status.reachable
            }
        }
        return RestController(sink: sink) { Int64(Date().timeIntervalSince1970 * 1000) }
    }()
    private let beltWarning = BeltStopNotification()
    /// Held while the treadmill is ending: its timers do not run in a suspended app.
    private var endingTask: BackgroundTask?

    /// The workout in progress on the watch.
    lazy var phone: PhoneLink = PhoneLink(scheduler: scheduler, testMode: testMode, log: log)

    lazy var treadmill: TreadmillRecording = makeTreadmill()
    /// For the watch: the snapshot says how far the set being recorded has got.
    private lazy var distanceFeed: DistanceFeed = DistanceFeed(
        scheduler: scheduler, recorded: { [weak self] in self?.treadmill.recordedDistance() },
        tell: { [weak self] in self?.phone.link.tellDistance($0) })
    private lazy var watchSetTicks: WatchSetTicks = WatchSetTicks(recording: treadmill, scheduler: scheduler)

    lazy var cardio: CardioSync = CardioSync(store: cardioStore) { [weak self] in
        self?.settings.config.map { CardioUploader(config: $0) }
    }

    lazy var health: HealthModel = HealthModel(settings: settings, log: log)
    lazy var web: WebHost = WebHost(container: self)
    /// The question of a `lifttracker://pair` link.
    lazy var pairing: PairingModel = PairingModel(settings: settings) { [weak self] in
        self?.router.toRoot()
        self?.serverChanged()
    }

    lazy var treadmillModel: TreadmillModel = {
        let model = TreadmillModel(
            recording: treadmill, cardio: cardio, scheduler: scheduler, memory: treadmillMemory, central: central)
        model.onFilledSet = { [weak self] in
            self?.router.toRoot()
            self?.web.treadmillChanged()
        }
        model.onStateChanged = { [weak self] state in
            self?.holdWhileEnding(state)
            self?.distanceFeed.update(startedAtMs: state.startedAtMs)
        }
        model.onSessionsChanged = { [weak self] in self?.syncCardio() }
        model.onOpened = { [weak self] in self?.sendEvent(BeltEvents.opened) }
        return model
    }()

    init(folder: URL = AppFolders.support) {
        settings = ServerSettingsStore(folder: folder, hasPage: PhonePageFiles.isInside)
        pageCopy = PageCopy(folder: folder)
        pageHand = PageCopy(handIn: folder)
        let testMode = TestMode(
            folder: AppFolders.testLog,
            initiallyOn: UserDefaults.standard.bool(forKey: "test_mode"),
            remember: { UserDefaults.standard.set($0, forKey: "test_mode") },
            open: AppContainer.openLog)
        self.testMode = testMode
        log = TestLogProxy(mode: testMode)
        pageURL = settings.page?.url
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
        beltWarning.onFailed = { [weak self] in self?.router.showTreadmill() }
        phone.link.onMessage = { [weak self] message in self?.watchSetTicks.receive(message) }
        phone.activate()
        if pageURL != nil { askNotificationPermission() }
    }

    func becameActive() {
        #if DEBUG
        if Demo.screenName != nil { return }
        #endif
        restActivity.endIfOver()
        health.sync(onlyIfDue: true)
        syncCardio()
        web.becameActive()
        phone.link.flush()
        beltWarning.becameActive()
    }

    /// Also a pulled down Control Center or a system prompt: nobody watches the countdown.
    func becameInactive() {
        #if DEBUG
        if Demo.screenName != nil { return }
        #endif
        treadmill.cancelStart()
    }

    func enteredBackground() {
        treadmillModel.enteredBackground()
    }

    /// "Only this phone".
    func choosePhoneOnly() {
        do {
            try settings.choosePhoneOnly()
        } catch {
            log.error(where: "settings", message: error.localizedDescription)
        }
        serverChanged()
    }

    /// Goes on without the server, with what its page handed over (docs/app-host.md).
    func leaveServer(hand: String) throws {
        // The server is forgotten only once the file is surely there.
        try pageHand.keep(hand)
        try settings.leaveForPhone()
        router.toRoot()
        serverChanged()
    }

    /// After the server was saved or removed, or the phone chosen.
    func serverChanged() {
        let page = settings.page
        if page == nil {
            web.close()
        }
        pageURL = page?.url
        cardio.refresh()
        if page != nil {
            web.open()
            askNotificationPermission()
        }
        // The page inside the app has nowhere to send them.
        if settings.config != nil {
            syncCardio()
            health.sync(onlyIfDue: true)
        }
    }

    private func holdWhileEnding(_ state: TreadmillState) {
        if state.ending || state.stoppingBelt {
            if endingTask == nil { endingTask = BackgroundTask("treadmill stop") }
        } else if endingTask != nil {
            // Later: the end of the grace time is followed at once by the stopping of the belt.
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    let now = self.treadmill.state
                    if now.ending || now.stoppingBelt { return }
                    self.endingTask?.end()
                    self.endingTask = nil
                }
            }
        }
    }

    /// Retries the sessions not uploaded yet; does nothing without a server.
    func syncCardio() {
        guard settings.config != nil else { return }
        let task = BackgroundTask("cardio upload")
        cardio.syncPending { task.end() }
    }

    /// For home automations (docs/automations.md): sent once and forgotten, lost without a server.
    func sendEvent(_ event: String) {
        guard let config = settings.config else { return }
        let task = BackgroundTask("event")
        Task { @MainActor in
            _ = await ApiClient().postEvent(config, event: event)
            task.end()
        }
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
                belt: beltWarning,
                onSaved: { [weak self] _ in
                    self?.cardio.refresh()
                    self?.syncCardio()
                },
                onEvent: { [weak self] in self?.sendEvent($0) },
                onRecordedSet: { [weak self] in self?.web.treadmillChanged() }))
        recording.sessionName = { TreadmillFormat.machine($0) }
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
