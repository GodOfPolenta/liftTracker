// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The question a pairing link opens. Any web page can hold such a link: nothing is sent to its server until `connect`.
@MainActor
final class PairingModel: ObservableObject {
    @Published private(set) var link: PairingLink?
    @Published private(set) var connecting = false
    @Published private(set) var failure: ClaimResult?

    private let settings: ServerSettingsStore
    private let onConnected: @MainActor () -> Void

    init(settings: ServerSettingsStore, onConnected: @escaping @MainActor () -> Void) {
        self.settings = settings
        self.onConnected = onConnected
    }

    /// The configured server this one takes the place of; nil when there is none or it is the same.
    var replaces: String? {
        settings.config.map(\.url).flatMap { $0 == link?.server ? nil : $0 }
    }

    /// The page inside the app is shown: its workouts do not go to the server by themselves.
    var leavesPhonePage: Bool { settings.config == nil && settings.phoneOnly }

    /// Changes that would stay behind under the old address; 0 when there is nothing to warn about.
    var unsent: Int {
        asksBeforeMoving(from: settings.config?.url, to: link?.server, unsent: settings.unsent) ? settings.unsent : 0
    }

    func open(_ text: String) {
        guard !connecting, let asked = PairingLink(text) else { return }
        failure = nil
        link = asked
    }

    func connect() {
        guard !connecting, let link else { return }
        connecting = true
        failure = nil
        Task {
            let result = await ApiClient().claimPairing(server: link.server, code: link.code, label: "iPhone")
            connecting = false
            guard case let .connected(token) = result else {
                failure = result
                return
            }
            guard (try? settings.save(url: link.server, token: token)) != nil else {
                failure = .unexpected(0)
                return
            }
            self.link = nil
            onConnected()
        }
    }

    /// The code may be spent already, so a running call is left to finish.
    func cancel() {
        if !connecting { link = nil }
    }
}

/// The question over whatever screen is open.
struct PairingSheet: ViewModifier {
    @ObservedObject var model: PairingModel

    func body(content: Content) -> some View {
        content.sheet(isPresented: Binding(get: { model.link != nil }, set: { if !$0 { model.cancel() } })) {
            PairingQuestion(
                server: model.link?.server ?? "", replaces: model.replaces, unsent: model.unsent,
                leavesPhonePage: model.leavesPhonePage, connecting: model.connecting, failure: model.failure,
                connect: model.connect, cancel: model.cancel)
                .interactiveDismissDisabled(model.connecting)
                .tint(Palette.text)
                .foregroundStyle(Palette.text)
        }
    }
}

struct PairingQuestion: View {
    let server: String
    var replaces: String?
    var unsent = 0
    var leavesPhonePage = false
    var connecting = false
    var failure: ClaimResult?
    let connect: () -> Void
    let cancel: () -> Void

    var body: some View {
        PageScaffold(L("pair_title"), back: false) {
            VStack(alignment: .leading, spacing: 12) {
                Text(verbatim: server)
                    .font(AppFont.strong(17))
                    .fixedSize(horizontal: false, vertical: true)
                Paragraph(L("pair_text"))
                if let replaces { Paragraph(L("pair_replaces", replaces)) }
                if unsent > 0 { Paragraph(L("server_unsent", String(unsent)), color: Palette.danger) }
                if leavesPhonePage { Paragraph(L("server_phone_stays")) }
                if ServerUrl.needsCleartextWarning(server) {
                    Paragraph(L("server_cleartext_warning"), color: Palette.danger)
                }
                if connecting { Paragraph(L("pair_connecting")) }
                if let failure { Paragraph(claimFailureText(failure, local: local), color: Palette.danger) }
                if failure == .unreachable, local {
                    Paragraph(L("server_local_network"), color: Palette.muted, small: true)
                    SecondaryButton(L("open_settings")) { openAppSettings() }
                }
            }
            .padding(.horizontal, pageMargin)
        } bottom: {
            VStack(spacing: 12) {
                PrimaryButton(L("pair_connect"), action: connect)
                SecondaryButton(L("action_cancel"), action: cancel)
            }
            .disabled(connecting)
            .padding(.horizontal, pageMargin)
            .padding(.vertical, 12)
            .frame(maxWidth: 640)
        }
    }

    private var local: Bool { ServerUrl.hostOf(server).map(ServerUrl.isPrivateHost) == true }
}

/// Why a code did not connect, in plain words. `local`: the server is on the home network, where there is more to check.
func claimFailureText(_ failure: ClaimResult, local: Bool) -> String {
    switch failure {
    case .wrongCode: L("pair_wrong_code")
    case .tooManyAttempts: L("pair_too_many")
    case .serverTooOld: L("pair_server_too_old")
    case .unreachable: L(local ? "server_unreachable_local" : "server_test_unreachable")
    case let .unexpected(code): L("server_test_other", String(code))
    case .connected: L("server_test_ok")
    }
}
