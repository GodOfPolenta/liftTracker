// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import LiftTrackerCore
import WatchKit

/// The test mode of this watch (docs/test-mode.md): files in Documents/test-log.
@MainActor
enum TestModeSetup {
    private static let key = "test_mode"

    static func make() -> TestMode {
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        let version = AppVersion.text
        let device = WKInterfaceDevice.current().model
        let system = WKInterfaceDevice.current().systemVersion
        return TestMode(
            folder: documents.appendingPathComponent("test-log", isDirectory: true),
            initiallyOn: UserDefaults.standard.bool(forKey: key),
            remember: { UserDefaults.standard.set($0, forKey: key) },
            open: { folder in
                let log = TestLog(folder: folder)
                log.start(version: version, device: device, sdk: system)
                return log
            }
        )
    }
}

/// Writes to the log of the moment, and nowhere while the test mode is off.
final class TestModeLog: EventLogging, Sendable {
    private let mode: TestMode

    init(_ mode: TestMode) { self.mode = mode }

    func event(_ type: String, _ fields: [(String, LogValue)]) {
        mode.log?.event(type, fields)
    }
}

enum AppVersion {
    static var text: String {
        let info = Bundle.main.infoDictionary
        let version = info?["CFBundleShortVersionString"] as? String ?? "?"
        let build = info?["CFBundleVersion"] as? String ?? "?"
        return "\(version) (\(build))"
    }
}
