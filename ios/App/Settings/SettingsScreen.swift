// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The app's own settings, opened from the web page or from the error page.
struct SettingsScreen: View {
    @ObservedObject private var phone: PhoneLink
    @StateObject private var testMode: TestModeModel
    private let router: AppRouter
    private let handoff: TreadmillHandoff
    @ObservedObject private var container: AppContainer
    private let requestMachine: @MainActor (MachineKind?) -> Void

    init(container: AppContainer) {
        self.container = container
        phone = container.phone
        _testMode = StateObject(wrappedValue: TestModeModel(mode: container.testMode))
        router = container.router
        handoff = container.handoff
        requestMachine = { container.treadmillModel.request($0) }
    }

    var body: some View {
        SettingsContent(
            watchOn: Binding(get: { phone.enabled }, set: { phone.setEnabled($0) }),
            watchState: Self.watchState(phone.status, enabled: phone.enabled),
            testMode: testMode,
            phonePage: container.pageURL == PhonePage.url,
            open: { route in
                // Opened by hand: no set of the workout is waiting, and any machine will do.
                if route == .treadmill {
                    handoff.clearPending()
                    requestMachine(nil)
                }
                router.show(route)
            })
    }

    static func watchState(_ status: WatchStatus, enabled: Bool) -> String {
        if !enabled { return L("watch_state_off") }
        if !status.supported { return L("watch_state_unsupported") }
        if !status.paired { return L("watch_state_not_paired") }
        if !status.installed { return L("watch_state_not_installed") }
        return L(status.reachable ? "watch_state_connected" : "watch_state_waiting")
    }
}

struct SettingsContent: View {
    @Binding var watchOn: Bool
    let watchState: String
    @ObservedObject var testMode: TestModeModel
    /// The page inside the app is the one shown.
    let phonePage: Bool
    let open: (Route) -> Void

    var body: some View {
        PageScaffold(L("settings_app_title")) {
            VStack(spacing: 0) {
                SettingsRow(L("watch_title"), description: "\(L("watch_desc"))\n\(watchState)",
                            action: { watchOn.toggle() }) {
                    AppSwitch(L("watch_title"), isOn: $watchOn)
                }
                SettingsRow(L("server_title"), description: L(phonePage ? "more_server_phone_desc" : "more_server_desc"),
                            action: { open(.server) })
                SettingsRow(L("health_title"), description: L("more_health_desc"), action: { open(.health) })
                SettingsRow(L("machine_any"), description: L("more_treadmill_desc"), action: { open(.treadmill) })
                TestModeRows(model: testMode)
                SettingsRow(L("check_title"), description: L("more_check_desc"), action: { open(.check) })
                Paragraph(L("more_version", AppInfo.version), color: Palette.muted, small: true)
                    .padding(.horizontal, pageMargin)
                    .padding(.vertical, 16)
            }
        }
    }
}
