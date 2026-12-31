// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI

/// The first start (ADR 0029): an invitation or a server, or only this phone. An app without the page inside shows the server screen.
struct WelcomeScreen: View {
    let usePhone: () -> Void
    let connect: () -> Void
    let settings: () -> Void

    var body: some View {
        PageScaffold(L("app_name"), back: false) {
            VStack(alignment: .leading, spacing: 8) {
                PrimaryButton(L("welcome_invited"), action: connect)
                Paragraph(L("welcome_invited_text"), color: Palette.muted, small: true)
                SecondaryButton(L("welcome_uninvited"), action: usePhone).padding(.top, 16)
                Paragraph(L("welcome_uninvited_text"), color: Palette.muted, small: true)
            }
            .padding(.horizontal, pageMargin)
        } bottom: {
            TextAction(L("settings_title"), action: settings)
            .padding(.horizontal, pageMargin)
            .padding(.vertical, 12)
            .frame(maxWidth: 640)
        }
    }
}
