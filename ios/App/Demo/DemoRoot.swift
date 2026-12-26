// SPDX-License-Identifier: AGPL-3.0-or-later
#if DEBUG
import LiftTrackerCore
import SwiftUI

/// One screen with made-up values: no hardware, no permission request, nothing stored.
struct DemoRoot: View {
    let name: String

    var body: some View {
        switch name {
        case "server": DemoServer()
        case "web-error": WebErrorView(retry: {}, settings: {}).background(Palette.background)
        case "settings": DemoSettings()
        case "health": health
        case "check": CheckContent(lines: CheckLine.lines(facts), again: {})
        default: DemoTreadmillScreen(name: name)
        }
    }

    private var health: some View {
        HealthContent(
            access: HealthAccess(asked: true, serverConfigured: true),
            status: HealthSyncStatus(lastSyncAt: Int64(Date().timeIntervalSince1970 * 1000), lastSent: 248),
            grant: {}, syncNow: {})
    }

    private var facts: InstallationFacts {
        let now = Date()
        let profile = EmbeddedProfile(data: now, days: 6)
        return InstallationFacts(
            phoneProfile: profile, watchProfile: EmbeddedProfile(data: now, days: 1),
            watch: WatchStatus(supported: true, paired: true, installed: true, reachable: false),
            lastHeart: now.addingTimeInterval(-3600), notificationsAllowed: true,
            serverConfigured: true, server: .ok)
    }
}

private extension EmbeddedProfile {
    /// A profile that ends in `days`, read the way a real one is.
    init?(data now: Date, days: Double) {
        let plist: [String: Any] = [
            "ExpirationDate": now.addingTimeInterval(days * 86_400),
            "Entitlements": ["com.apple.developer.healthkit": true],
        ]
        guard let data = try? PropertyListSerialization.data(fromPropertyList: plist, format: .xml, options: 0),
              let profile = EmbeddedProfile.parse(data)
        else { return nil }
        self = profile
    }
}

private struct DemoServer: View {
    @StateObject private var container = AppContainer.demo()

    var body: some View {
        ServerScreen(container: container, firstRun: true)
    }
}

private struct DemoSettings: View {
    @StateObject private var testMode = TestModeModel(
        mode: TestMode(
            folder: URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("demo-log"),
            initiallyOn: false, remember: { _ in }, open: { TestLog(folder: $0) }))

    var body: some View {
        SettingsContent(
            watchOn: .constant(true), watchState: L("watch_state_connected"), testMode: testMode, open: { _ in })
    }
}

private struct DemoTreadmillScreen: View {
    private let name: String
    @StateObject private var model: TreadmillModel

    init(name: String) {
        self.name = name
        _model = StateObject(wrappedValue: DemoTreadmill.model(name))
    }

    var body: some View {
        TreadmillScreen(model: model, scrollTo: name == "treadmill-range" ? "range" : nil)
    }
}
#endif
