// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI

/// Test mode, the permission for the heart rate and the version.
struct MoreView: View {
    @ObservedObject var model: WatchModel

    var body: some View {
        let _ = model.revision
        MoreList(
            testMode: Binding(get: { model.testMode.enabled }, set: { model.setTestMode($0) }),
            permission: model.health.permission,
            allow: model.allowHeartRate
        )
    }
}

struct MoreList: View {
    @Binding var testMode: Bool
    let permission: HeartPermission
    let allow: @MainActor () -> Void

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                Text(Strings.text("workout_more"))
                    .font(AppFont.title(20))
                Toggle(isOn: $testMode) {
                    Text(Strings.text("test_mode_title")).font(AppFont.strong(16))
                }
                .tint(Palette.ok)
                note("test_mode_desc")
                Text(Strings.text("heart_title"))
                    .font(AppFont.strong(16))
                    .padding(.top, 6)
                note(permissionKey)
                if permission == .notAsked {
                    Button(action: { allow() }) {
                        Text(Strings.text("heart_allow")).font(AppFont.strong(16))
                    }
                }
                Text(Strings.text("version") + " " + AppVersion.text)
                    .font(AppFont.text(13, relativeTo: .footnote))
                    .foregroundStyle(Palette.muted)
                    .padding(.top, 6)
            }
            .multilineTextAlignment(.center)
            .padding(.horizontal, 6)
        }
        .foregroundStyle(Palette.text)
    }

    private func note(_ key: String) -> some View {
        Text(Strings.text(key))
            .font(AppFont.text(14, relativeTo: .footnote))
            .foregroundStyle(Palette.muted)
    }

    private var permissionKey: String {
        switch permission {
        case .unavailable: "heart_unavailable"
        case .notAsked: "heart_not_asked"
        case .denied: "heart_denied"
        case .asked: "heart_asked"
        }
    }
}
