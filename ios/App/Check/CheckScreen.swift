// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI
import UserNotifications

struct CheckScreen: View {
    @ObservedObject private var phone: PhoneLink
    private let settings: ServerSettingsStore
    @State private var facts = InstallationFacts()

    init(container: AppContainer) {
        phone = container.phone
        settings = container.settings
    }

    var body: some View {
        var shown = facts
        shown.watch = phone.status
        shown.lastHeart = phone.lastHeart
        return CheckContent(lines: CheckLine.lines(shown), again: { Task { await load() } })
            .task { await load() }
    }

    private func load() async {
        facts.phoneProfile = InstallationFacts.embeddedProfile(Bundle.main.bundleURL)
        facts.watchProfile = InstallationFacts.watchEmbeddedProfile()
        let notifications = await UNUserNotificationCenter.current().notificationSettings()
        facts.notificationsAllowed = notifications.authorizationStatus == .authorized
        let config = settings.config
        facts.serverConfigured = config != nil
        facts.phoneOnly = settings.phoneOnly
        facts.server = nil
        guard let config else { return }
        let result = await ApiClient().testConnection(config)
        facts.server = result.status
        facts.serverCode = result.code
    }
}

struct CheckContent: View {
    let lines: [CheckLine]
    let again: () -> Void

    var body: some View {
        PageScaffold(L("check_title")) {
            VStack(alignment: .leading, spacing: 16) {
                ForEach(lines) { line in CheckRow(line: line) }
                SecondaryButton(L("check_again"), action: again)
            }
            .padding(.horizontal, pageMargin)
        }
    }
}

/// A sign and words: never the colour alone.
private struct CheckRow: View {
    let line: CheckLine

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: symbol)
                .font(.title3)
                .foregroundStyle(color)
                .frame(minWidth: 28)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(line.title).font(AppFont.strong(16))
                Text("\(word): \(line.detail)")
                    .font(AppFont.text(14, relativeTo: .subheadline))
                if let advice = line.advice {
                    Text(advice)
                        .font(AppFont.text(14, relativeTo: .subheadline))
                        .foregroundStyle(Palette.muted)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityElement(children: .combine)
    }

    private var symbol: String {
        switch line.sign {
        case .ok: "checkmark.circle.fill"
        case .warning: "exclamationmark.triangle.fill"
        case .problem: "xmark.octagon.fill"
        case .unknown: "questionmark.circle"
        }
    }

    private var color: Color {
        switch line.sign {
        case .ok: Palette.ok
        case .warning: Palette.warm
        case .problem: Palette.danger
        case .unknown: Palette.muted
        }
    }

    private var word: String {
        switch line.sign {
        case .ok: L("check_sign_ok")
        case .warning: L("check_sign_warning")
        case .problem: L("check_sign_problem")
        case .unknown: L("check_sign_unknown")
        }
    }
}
