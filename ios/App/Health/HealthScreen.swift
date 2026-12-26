// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

struct HealthScreen: View {
    @ObservedObject var model: HealthModel

    var body: some View {
        HealthContent(
            access: model.access, status: model.status,
            grant: { model.requestAccess() }, syncNow: { model.sync(onlyIfDue: false) })
            .onAppear { model.refresh() }
    }
}

struct HealthContent: View {
    let access: HealthAccess?
    let status: HealthSyncStatus
    let grant: () -> Void
    let syncNow: () -> Void

    var body: some View {
        PageScaffold(L("health_title")) {
            VStack(alignment: .leading, spacing: 12) {
                Paragraph(L("health_intro"), color: Palette.muted, small: true)
                if let access {
                    if access.available {
                        available(access)
                    } else {
                        Paragraph(L("health_unavailable"))
                    }
                }
            }
            .padding(.horizontal, pageMargin)
        }
    }

    @ViewBuilder private func available(_ access: HealthAccess) -> some View {
        Text(L(access.asked ? "health_permissions_asked" : "health_permissions_needed"))
            .font(AppFont.strong(17))
            .fixedSize(horizontal: false, vertical: true)
        SecondaryButton(L("health_grant"), action: grant)
        Paragraph(L("health_grant_hint"), color: Palette.muted, small: true)
        if access.requestFailed { Paragraph(L("health_request_failed"), color: Palette.danger) }
        if !access.serverConfigured { Paragraph(L("health_no_server")) }
        PrimaryButton(L("health_sync_now"), action: syncNow)
            .disabled(status.running || !access.serverConfigured || !access.asked)
        result
    }

    @ViewBuilder private var result: some View {
        if status.running { Paragraph(L("health_syncing")) }
        if let last = status.lastSyncAt {
            let time = Date(timeIntervalSince1970: Double(last) / 1000)
                .formatted(date: .abbreviated, time: .shortened)
            Paragraph(L("health_last_sync", time, String(status.lastSent)))
        } else {
            Paragraph(L("health_never_synced"))
        }
        if status.lastSkipped > 0 { Paragraph(L("health_skipped", String(status.lastSkipped))) }
        if let error = status.error {
            Paragraph(L("health_error", Self.text(error)), color: Palette.danger)
        }
    }

    private static func text(_ error: HealthError) -> String {
        switch error {
        case .unreachable: L("upload_error_unreachable")
        case .unauthorized: L("upload_error_unauthorized")
        case .server: L("upload_error_server")
        case .rejected: L("upload_error_rejected")
        case .readFailed: L("health_error_read")
        }
    }
}
