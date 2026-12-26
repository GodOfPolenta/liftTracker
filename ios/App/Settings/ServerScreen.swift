// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

struct ServerScreen: View {
    @StateObject private var model: ServerModel
    private let firstRun: Bool
    private let router: AppRouter
    @State private var askRemove = false

    init(container: AppContainer, firstRun: Bool) {
        _model = StateObject(wrappedValue: ServerModel(store: container.settings) { [weak container] in
            container?.serverChanged()
        })
        self.firstRun = firstRun
        router = container.router
    }

    var body: some View {
        PageScaffold(L("server_title"), back: !firstRun) {
            VStack(alignment: .leading, spacing: 12) {
                if firstRun { Paragraph(L("server_welcome")) }
                Paragraph(L("server_intro"), color: Palette.muted, small: true)
                urlField
                if model.cleartextWarning {
                    Paragraph(L("server_cleartext_warning"), color: Palette.danger, small: true)
                }
                codeField
                PrimaryButton(L("action_save"), action: { model.save() })
                    .disabled(model.claiming)
                claimResults
                SecondaryButton(L("server_test"), action: { model.test() })
                    .disabled(!model.canTest)
                results
                if model.saved && !firstRun {
                    TextAction(L("server_remove"), danger: true) { askRemove = true }
                }
                if firstRun {
                    TextAction(L("settings_title")) { router.show(.settings) }
                        .frame(maxWidth: .infinity)
                }
            }
            .padding(.horizontal, pageMargin)
            // Neither may change while the code is on its way.
            .disabled(model.claiming)
        }
        .confirmationDialog(L("server_remove_q"), isPresented: $askRemove, titleVisibility: .visible) {
            Button(L("server_remove"), role: .destructive) { model.remove() }
            Button(L("action_cancel"), role: .cancel) {}
        }
    }

    private var urlField: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(L("server_url")).font(AppFont.strong(14, relativeTo: .subheadline))
            TextField(L("server_url"), text: $model.url, prompt: Text(verbatim: "http://192.168.1.10:8000"))
                .keyboardType(.URL)
                .textContentType(.URL)
                .modifier(FieldLook())
            Paragraph(
                L(model.urlInvalid ? "server_url_invalid" : "server_url_hint"),
                color: model.urlInvalid ? Palette.danger : Palette.muted, small: true)
        }
    }

    private var codeField: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(L("server_code")).font(AppFont.strong(14, relativeTo: .subheadline))
            HStack(spacing: 4) {
                Group {
                    if model.hidesToken {
                        SecureField(L("server_code"), text: $model.token)
                    } else {
                        TextField(L("server_code"), text: $model.token, prompt: Text(verbatim: "ABCD-EFGH"))
                    }
                }
                .modifier(FieldLook())
                if Credential.isToken(model.token) {
                    Button {
                        model.showToken.toggle()
                    } label: {
                        Image(systemName: model.showToken ? "eye.slash" : "eye")
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(PlainPressStyle())
                    .accessibilityLabel(L("server_token_toggle"))
                }
            }
            Paragraph(
                L(model.tokenMissing ? "server_code_missing" : "server_code_hint"),
                color: model.tokenMissing ? Palette.danger : Palette.muted, small: true)
        }
    }

    @ViewBuilder private var claimResults: some View {
        if model.claiming { Paragraph(L("pair_connecting")) }
        if let failure = model.claimFailure { Paragraph(Self.text(failure), color: Palette.danger) }
    }

    @ViewBuilder private var results: some View {
        if model.saved { Paragraph(L("server_saved")) }
        if model.testing { Paragraph(L("server_testing")) }
        if let status = model.status {
            Paragraph(
                Self.text(status, code: model.httpCode),
                color: status == .ok ? Palette.ok : Palette.danger)
        }
        if model.mayNeedLocalNetwork {
            Paragraph(L("server_local_network"), color: Palette.muted, small: true)
            SecondaryButton(L("open_settings")) { openAppSettings() }
        }
    }

    private static func text(_ failure: ClaimResult) -> String {
        switch failure {
        case .wrongCode: L("pair_wrong_code")
        case .tooManyAttempts: L("pair_too_many")
        case .serverTooOld: L("pair_server_too_old")
        case .unreachable: L("server_test_unreachable")
        case let .unexpected(code): L("server_test_other", String(code))
        case .connected: L("server_test_ok")
        }
    }

    nonisolated static func text(_ status: ConnectionStatus, code: Int?) -> String {
        switch status {
        case .ok: L("server_test_ok")
        case .unauthorized: L("server_test_unauthorized")
        case .unreachable: L("server_test_unreachable")
        case .other: L("server_test_other", String(code ?? 0))
        }
    }
}

private struct FieldLook: ViewModifier {
    func body(content: Content) -> some View {
        content
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .padding(.horizontal, 14)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(Palette.panel, in: RoundedRectangle(cornerRadius: 14))
    }
}
