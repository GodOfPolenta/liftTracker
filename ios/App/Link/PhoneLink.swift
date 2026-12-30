// SPDX-License-Identifier: AGPL-3.0-or-later
import HealthKit
import LiftTrackerCore
import SwiftUI
import WatchConnectivity

/// What the settings and the installation check show of the watch.
struct WatchStatus: Equatable {
    var supported = false
    var activated = false
    var paired = false
    var installed = false
    var reachable = false
}

/// Carries `WatchPhoneLink` over WatchConnectivity (docs/ios.md).
@MainActor
final class PhoneLink: NSObject, ObservableObject {
    static let lastHeartKey = "watch_last_heart_ms"

    let link: WatchPhoneLink
    @Published private(set) var status = WatchStatus()
    @Published private(set) var enabled: Bool

    private let session: WCSession? = WCSession.isSupported() ? WCSession.default : nil
    private let testMode: TestMode
    private let log: EventLogging
    private let healthStore = HKHealthStore()

    init(scheduler: LiftTrackerCore.Scheduler, testMode: TestMode, log: EventLogging) {
        link = WatchPhoneLink(scheduler: scheduler, values: DefaultsKeyValues(prefix: "phone."), log: log)
        enabled = link.enabled
        self.testMode = testMode
        self.log = log
        super.init()
        status.supported = session != nil
        link.onPublish = { [weak self] snapshot in self?.send(snapshot) }
        link.onRoutines = { [weak self] routines in self?.send(nil, routines: routines) }
        link.onWorkoutStarted = { [weak self] done in self?.startWatchApp(done) }
    }

    func activate() {
        session?.delegate = self
        session?.activate()
    }

    func setEnabled(_ on: Bool) {
        link.setEnabled(on)
        enabled = on
    }

    /// When the last heart rate arrived from the watch.
    var lastHeart: Date? {
        let ms = UserDefaults.standard.double(forKey: Self.lastHeartKey)
        return ms > 0 ? Date(timeIntervalSince1970: ms / 1000) : nil
    }

    /// What changed goes as a message to a watch app that is open; the context always holds the latest of both.
    private func send(_ snapshot: PublishedSnapshot?, routines: String? = nil) {
        guard let session, session.activationState == .activated, session.isPaired, session.isWatchAppInstalled
        else { return }
        do {
            var context: [String: Any] = [:]
            var messages: [WatchPayload.Encoded] = []
            if let latest = snapshot ?? link.published {
                let encoded = try WatchPayload.snapshot(latest.json, version: latest.version, using: Zlib())
                context.merge(encoded.dictionary) { $1 }
                if snapshot != nil { messages.append(encoded) }
            }
            // Until the page has prepared them again, those the watch may not have had yet.
            if link.enabled, let before = session.applicationContext[WatchPayload.routinesKey] {
                context[WatchPayload.routinesKey] = before
            }
            if link.enabled, let latest = routines ?? link.routines {
                // A list too large is no reason to keep the workout from the watch.
                do {
                    let encoded = try WatchPayload.routines(latest, using: Zlib())
                    context.merge(encoded.dictionary) { $1 }
                    if routines != nil { messages.append(encoded) }
                } catch {
                    log.error(where: "watch", message: "routines: \(error)")
                }
            }
            guard !context.isEmpty else { return }
            try session.updateApplicationContext(context)
            for message in messages where session.isReachable && message.fitsInteractive {
                Self.sendMessage(session, message.dictionary, log)
            }
        } catch {
            log.error(where: "watch", message: error.localizedDescription)
        }
    }

    private nonisolated static func sendMessage(_ session: WCSession, _ message: [String: Any], _ log: EventLogging) {
        let proxy = log as? TestLogProxy
        session.sendMessage(message, replyHandler: nil) { error in
            proxy?.error(where: "watch", message: error.localizedDescription)
        }
    }

    private func startWatchApp(_ done: @escaping @MainActor @Sendable (Bool) -> Void) {
        guard HKHealthStore.isHealthDataAvailable(), status.installed else {
            done(false)
            return
        }
        Self.start(healthStore, log as? TestLogProxy, done)
    }

    private nonisolated static func start(
        _ store: HKHealthStore, _ log: TestLogProxy?, _ done: @escaping @MainActor @Sendable (Bool) -> Void
    ) {
        let configuration = HKWorkoutConfiguration()
        configuration.activityType = .traditionalStrengthTraining
        configuration.locationType = .indoor
        store.startWatchApp(with: configuration) { started, error in
            if let error { log?.error(where: "healthkit", message: error.localizedDescription) }
            DispatchQueue.main.async {
                MainActor.assumeIsolated { done(started) }
            }
        }
    }

    private func update(_ next: WatchStatus) {
        let was = status
        status = next
        if was.reachable != next.reachable {
            log.event("link", [("state", .string(next.reachable ? "reachable" : "unreachable"))])
        }
        // What was published before the session was ready, or while the watch was away.
        let ready = next.installed && (!was.installed || (next.reachable && !was.reachable))
        // With the option off only the end of a workout is left to send.
        if ready {
            let snapshot = link.published.flatMap { link.enabled || !$0.running ? $0 : nil }
            let routines = link.enabled ? link.routines : nil
            if snapshot != nil || routines != nil { send(snapshot, routines: routines) }
        }
        if next.installed && (!was.installed || !was.activated && next.activated) { link.retryOpen() }
        if next.reachable { link.flush() }
    }

    /// `arrived`: just now, and not left from before the app started.
    private func received(_ messages: WatchPayload.FromWatch, arrived: Bool) {
        if arrived && link.enabled && (messages.live != nil || messages.heart != nil) {
            UserDefaults.standard.set(Date().timeIntervalSince1970 * 1000, forKey: Self.lastHeartKey)
        }
        for message in [messages.events, messages.heart, messages.live].compactMap({ $0 }) {
            link.receive(message)
        }
    }
}

/// The delegate is called on a background queue: values are taken out there, then handed over in order.
extension PhoneLink: WCSessionDelegate {
    nonisolated func session(
        _ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?
    ) {
        if let error { report(error.localizedDescription) }
        statusChanged(session)
        // What the watch left while the app did not run.
        if activationState == .activated { take(session.receivedApplicationContext, arrived: false) }
    }

    nonisolated func sessionDidBecomeInactive(_ session: WCSession) {}

    nonisolated func sessionDidDeactivate(_ session: WCSession) {
        // Another watch was chosen.
        session.activate()
    }

    nonisolated func sessionWatchStateDidChange(_ session: WCSession) {
        statusChanged(session)
    }

    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        statusChanged(session)
    }

    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        take(message)
    }

    nonisolated func session(
        _ session: WCSession, didReceiveMessage message: [String: Any],
        replyHandler: @escaping ([String: Any]) -> Void
    ) {
        replyHandler([:])
        take(message)
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        take(applicationContext)
    }

    /// The test log files of the watch.
    nonisolated func session(_ session: WCSession, didReceive file: WCSessionFile) {
        // The file is gone when this returns.
        let folder = URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        let copy = folder.appendingPathComponent(file.fileURL.lastPathComponent)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try FileManager.default.copyItem(at: file.fileURL, to: copy)
        } catch {
            report(error.localizedDescription)
            return
        }
        onMain { phone in
            phone.testMode.importWatchFile(copy)
            try? FileManager.default.removeItem(at: folder)
        }
    }

    private nonisolated func take(_ dictionary: [String: Any], arrived: Bool = true) {
        let messages = WatchPayload.decodeMessages(dictionary, using: Zlib())
        onMain { $0.received(messages, arrived: arrived) }
    }

    private nonisolated func statusChanged(_ session: WCSession) {
        let next = WatchStatus(
            supported: true, activated: session.activationState == .activated,
            paired: session.isPaired, installed: session.isWatchAppInstalled,
            reachable: session.activationState == .activated && session.isReachable)
        onMain { $0.update(next) }
    }

    private nonisolated func report(_ message: String) {
        onMain { $0.log.error(where: "watch", message: message) }
    }

    private nonisolated func onMain(_ action: @escaping @MainActor @Sendable (PhoneLink) -> Void) {
        DispatchQueue.main.async {
            MainActor.assumeIsolated { action(self) }
        }
    }
}

/// The live value of the watch as a heart rate source of the treadmill.
@MainActor
final class WatchHeartSource: LiveHeartSource {
    private let phone: PhoneLink

    init(phone: PhoneLink) { self.phone = phone }

    func bpm() -> Int? { phone.link.freshBpm }
}
