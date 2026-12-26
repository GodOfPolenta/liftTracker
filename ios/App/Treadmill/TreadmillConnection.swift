// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// Search, connect and record buttons of the current phase.
struct TreadmillConnection: View {
    @ObservedObject var model: TreadmillModel

    private var state: TreadmillState { model.state }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            switch state.phase {
            case .idle:
                if model.scanning {
                    SecondaryButton(L("treadmill_stop")) { model.stopScan() }
                    ProgressView().frame(maxWidth: .infinity)
                } else {
                    PrimaryButton(L("treadmill_scan")) { model.startScan() }
                }
            case .connecting:
                Paragraph(L("treadmill_connecting", state.deviceName ?? ""))
                ProgressView().frame(maxWidth: .infinity)
                SecondaryButton(L("treadmill_disconnect")) { model.disconnect() }
            case .connected:
                connected
            case .recording:
                recording
            }
        }
    }

    @ViewBuilder private var connected: some View {
        Paragraph(L("treadmill_connected", state.deviceName ?? ""))
        if state.stoppingBelt {
            title("treadmill_stopping")
        } else if let seconds = state.startCountdown {
            countdown(seconds)
        } else {
            startActions
        }
    }

    /// Starts the belt, or records without doing so.
    @ViewBuilder private var startActions: some View {
        let free = state.finished == nil
        let still = state.live.speedMps.map { $0 < BeltWatcher.movingMps } ?? false
        if state.canStopBelt && still {
            PrimaryButton(L("treadmill_belt_start")) { model.press(belt: true) }
                .disabled(!free || state.startingBelt)
            if state.startingBelt { ProgressView().frame(maxWidth: .infinity) }
            TextAction(L("treadmill_record_only")) { model.press(belt: false) }
                .disabled(!free)
                .frame(maxWidth: .infinity)
        } else {
            PrimaryButton(L("treadmill_record_start")) { model.press(belt: false) }
                .disabled(!free)
        }
        SecondaryButton(L("treadmill_disconnect")) { model.disconnect() }
    }

    private func countdown(_ seconds: Int) -> some View {
        VStack(spacing: 8) {
            Text(String(seconds))
                .font(AppFont.title(96, relativeTo: .largeTitle))
                .accessibilityAddTraits(.updatesFrequently)
            Text(L("treadmill_countdown_warning"))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            PrimaryButton(L("treadmill_cancel")) { model.cancelStart() }
        }
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder private var recording: some View {
        let treadmill = state.kind == .treadmill
        title(state.reconnecting ? "treadmill_reconnecting" : "treadmill_recording")
        if state.ending { title("treadmill_ending") }
        PrimaryButton(L(treadmill ? "treadmill_end_save" : "machine_end_save")) { model.endNow() }
        TextAction(L(treadmill ? "treadmill_record_only_stop" : "machine_end_review")) { model.stopRecording() }
            .frame(maxWidth: .infinity)
    }

    private func title(_ key: String) -> some View {
        Text(L(key))
            .font(AppFont.strong(17))
            .fixedSize(horizontal: false, vertical: true)
    }
}
