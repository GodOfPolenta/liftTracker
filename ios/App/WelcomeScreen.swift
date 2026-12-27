// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI

/// The first start (ADR 0029): only this phone, or a server. An app without the page inside shows the server screen.
struct WelcomeScreen: View {
    let usePhone: () -> Void
    let connect: () -> Void
    let settings: () -> Void

    var body: some View {
        PageScaffold(L("app_name"), back: false) {
            VStack(alignment: .leading, spacing: 12) {
                Paragraph(L("welcome_phone_text"))
                Paragraph(L("welcome_server_text"))
            }
            .padding(.horizontal, pageMargin)
        } bottom: {
            VStack(spacing: 12) {
                PrimaryButton(L("welcome_phone"), action: usePhone)
                SecondaryButton(L("welcome_server"), action: connect)
                TextAction(L("settings_title"), action: settings)
            }
            .padding(.horizontal, pageMargin)
            .padding(.vertical, 12)
            .frame(maxWidth: 640)
        }
    }
}
