// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import LiftTrackerCore
import WatchConnectivity

/// The way to the phone over WatchConnectivity (docs/ios.md).
@MainActor
final class PhoneLink: NSObject, WatchSending {
    var onSnapshot: ((String, Int64) -> Void)?
    var onRoutines: ((String) -> Void)?
    var onReachability: (() -> Void)?
    var onContentDelivered: (() -> Void)?

    private let log: EventLogging
    private let testMode: TestMode
    private let session: WCSession? = WCSession.isSupported() ? .default : nil
    /// What the application context holds: the latest events and heart messages.
    private var context: [String: Any] = [:]
    private static let sentKey = "test_log_sent"

    init(log: EventLogging, testMode: TestMode) {
        self.log = log
        self.testMode = testMode
        super.init()
    }

    func activate() {
        session?.delegate = self
        session?.activate()
    }

    var isReachable: Bool {
        guard let session, session.activationState == .activated else { return false }
        return session.isReachable
    }

    func send(events: String?, heart: String?) {
        do {
            let payload = try WatchPayload.messages(events: events, heart: heart, using: Zlib())
            // Also kept when sent as a message, so that a later context does not lose it.
            context.merge(payload.dictionary) { _, new in new }
            let asMessage = isReachable && payload.fitsInteractive
            // A phone app woken for the message may be closed before its page has taken a workout: the context stays.
            if events != nil || !asMessage { updateContext() }
            guard let session, asMessage else { return }
            session.sendMessage(payload.dictionary, replyHandler: nil) { @Sendable [weak self] error in
                let message = error.localizedDescription
                Task { @MainActor in
                    self?.log.error(where: "connectivity", message: message)
                    self?.updateContext()
                }
            }
        } catch {
            log.error(where: "connectivity", message: "\(error)")
        }
    }

    func send(live: String) {
        guard let session, isReachable else { return }
        let sink = log as? TestModeLog
        session.sendMessage(WatchPayload.live(live).dictionary, replyHandler: nil) { @Sendable error in
            sink?.error(where: "connectivity", message: error.localizedDescription)
        }
    }

    private func updateContext() {
        guard let session, session.activationState == .activated, !context.isEmpty else { return }
        do {
            try session.updateApplicationContext(context)
        } catch {
            log.error(where: "connectivity", message: error.localizedDescription)
        }
    }

    // MARK: Test log files

    /// Hands the files to the phone; one already sent with the same size is left out.
    func transfer(_ files: [URL]) {
        guard let session, session.activationState == .activated else { return }
        let sent = UserDefaults.standard.dictionary(forKey: Self.sentKey) as? [String: Int] ?? [:]
        let waiting = Set(session.outstandingFileTransfers.map { $0.file.fileURL.lastPathComponent })
        for file in files {
            let name = file.lastPathComponent
            let size = (try? file.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
            if size == 0 || sent[name] == size || waiting.contains(name) { continue }
            session.transferFile(file, metadata: ["size": size])
        }
    }

    private func transferred(_ name: String, size: Int) {
        var sent = UserDefaults.standard.dictionary(forKey: Self.sentKey) as? [String: Int] ?? [:]
        let kept = Set(testMode.files().map(\.lastPathComponent))
        sent = sent.filter { kept.contains($0.key) }
        sent[name] = size
        UserDefaults.standard.set(sent, forKey: Self.sentKey)
    }

    private func activated(error: String?) {
        if let error { log.error(where: "connectivity", message: error) }
        // What was sent last, so that a new context keeps it.
        if let session { context = session.applicationContext.merging(context) { _, new in new } }
        onReachability?()
        onContentDelivered?()
    }
}

extension PhoneLink: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState,
                             error: Error?) {
        let message = error?.localizedDescription
        // The snapshot that arrived while the app did not run.
        receive(session.receivedApplicationContext)
        Task { @MainActor in self.activated(error: message) }
    }

    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        Task { @MainActor in self.onReachability?() }
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        receive(applicationContext)
    }

    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        receive(message)
    }

    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any],
                             replyHandler: @escaping ([String: Any]) -> Void) {
        receive(message)
        replyHandler([:])
    }

    nonisolated func session(_ session: WCSession, didFinish fileTransfer: WCSessionFileTransfer, error: Error?) {
        let name = fileTransfer.file.fileURL.lastPathComponent
        let size = fileTransfer.file.metadata?["size"] as? Int ?? 0
        let message = error?.localizedDescription
        Task { @MainActor in
            if let message {
                self.log.error(where: "connectivity", message: message)
            } else {
                self.transferred(name, size: size)
            }
        }
    }

    /// Decodes on the queue of the delegate; only plain values go to the main actor.
    private nonisolated func receive(_ dictionary: [String: Any]) {
        let snapshot = WatchPayload.decodeSnapshot(dictionary, using: Zlib())
        let routines = WatchPayload.decodeRoutines(dictionary, using: Zlib())
        Task { @MainActor in
            if let snapshot { self.onSnapshot?(snapshot.json, snapshot.version) }
            if let routines { self.onRoutines?(routines) }
            self.onContentDelivered?()
        }
    }
}
