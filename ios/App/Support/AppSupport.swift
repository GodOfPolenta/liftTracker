// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import UIKit
import UserNotifications

enum AppFolders {
    static let support = folder(.applicationSupportDirectory)
    static let testLog = folder(.documentDirectory).appendingPathComponent("test-log", isDirectory: true)

    private static func folder(_ directory: FileManager.SearchPathDirectory) -> URL {
        let found = FileManager.default.urls(for: directory, in: .userDomainMask).first
        return found ?? URL(fileURLWithPath: NSTemporaryDirectory())
    }
}

enum AppInfo {
    static var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
    }
}

/// The words of Localizable.strings.
func L(_ key: String) -> String {
    NSLocalizedString(key, comment: "")
}

func L(_ key: String, _ arguments: CVarArg...) -> String {
    String(format: NSLocalizedString(key, comment: ""), locale: Locale.current, arguments: arguments)
}

/// Passes on to the test log while it is on.
final class TestLogProxy: EventLogging, @unchecked Sendable {
    private let mode: TestMode

    init(mode: TestMode) { self.mode = mode }

    func event(_ type: String, _ fields: [(String, LogValue)]) {
        mode.log?.event(type, fields)
    }
}

/// Asks the system for some time to finish, when the app is or goes into the background.
@MainActor
final class BackgroundTask {
    private var identifier = UIBackgroundTaskIdentifier.invalid

    init(_ name: String) {
        // The handler keeps this object until the task has ended.
        identifier = UIApplication.shared.beginBackgroundTask(withName: name) {
            MainActor.assumeIsolated { self.end() }
        }
    }

    func end() {
        guard identifier != .invalid else { return }
        let ended = identifier
        identifier = .invalid
        UIApplication.shared.endBackgroundTask(ended)
    }
}

enum NotificationPermission {
    /// Asks the first time only; everything works without it, only the notifications are missing.
    static func request() async {
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
    }
}

@MainActor
func openAppSettings() {
    guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
    UIApplication.shared.open(url)
}
