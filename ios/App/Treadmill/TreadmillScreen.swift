// SPDX-License-Identifier: AGPL-3.0-or-later
import CoreBluetooth
import LiftTrackerCore
import SwiftUI

/// The screen of the connected cardio machine (docs/treadmill.md, docs/cardio-machines.md): the
/// same words and order as on Android.
struct TreadmillScreen: View {
    @ObservedObject var model: TreadmillModel
    /// Nil for the demo screens.
    var central: BluetoothCentral?
    /// Demo screens only: the card to bring into view.
    var scrollTo: String?

    @State private var toDelete: String?
    @State private var askDiscard = false

    init(model: TreadmillModel, central: BluetoothCentral? = nil, scrollTo: String? = nil) {
        self.model = model
        self.central = central
        self.scrollTo = scrollTo
    }

    var body: some View {
        ScrollViewReader { proxy in
            PageScaffold(TreadmillFormat.machine(model.kind)) {
                header
                if model.state.phase == .idle { foundDevices }
                if let finished = model.state.finished {
                    SummaryCard(finished: finished, save: { model.save() }, discard: { askDiscard = true })
                        .padding(.horizontal, pageMargin)
                }
                connectedCards
                SavedSessions(list: model.sessions, delete: { toDelete = $0 })
            } bottom: {
                if model.state.canStopBelt { StopBeltBar(stop: { model.stopBelt() }) }
            }
            .onAppear {
                model.open()
                if let scrollTo {
                    DispatchQueue.main.async { proxy.scrollTo(scrollTo, anchor: .top) }
                }
            }
        }
        .onDisappear { model.leave() }
        .confirmationDialog(L("treadmill_discard_q"), isPresented: $askDiscard, titleVisibility: .visible) {
            Button(L("treadmill_discard"), role: .destructive) { model.discard() }
            Button(L("action_back"), role: .cancel) {}
        }
        .alert(L("treadmill_range_ask_title"), isPresented: $model.askRange) {
            Button(L("treadmill_range_ask_use")) { model.useRange() }
            Button(L("treadmill_range_ask_change"), role: .cancel) {}
        } message: {
            let range = model.state.control.range
            Text(L("treadmill_range_ask_text", String(range.lowBpm), String(range.highBpm)))
        }
        .confirmationDialog(
            L("treadmill_delete_q"),
            isPresented: Binding(get: { toDelete != nil }, set: { if !$0 { toDelete = nil } }),
            titleVisibility: .visible,
            presenting: toDelete
        ) { id in
            Button(L("treadmill_delete"), role: .destructive) { model.delete(id) }
            Button(L("action_back"), role: .cancel) {}
        }
    }

    /// What the screen is for, what went wrong and the buttons of the current phase.
    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            if model.state.notice == .stopFailed {
                WarningBanner(text: TreadmillFormat.notice(.stopFailed, .treadmill))
            }
            Paragraph(intro, color: Palette.muted, small: true)
            if let notice = model.state.notice, notice != .stopFailed {
                Paragraph(TreadmillFormat.notice(notice, model.state.kind ?? model.kind), color: Palette.danger)
            }
            if let central {
                BluetoothProblem(central: central, scanFailed: model.scanFailed)
            }
            TreadmillConnection(model: model)
        }
        .padding(.horizontal, pageMargin)
    }

    private var intro: String {
        switch model.kind {
        case .treadmill: L("treadmill_record_intro")
        case nil: L("machine_intro_any")
        default: L("machine_intro")
        }
    }

    private var foundDevices: some View {
        ForEach(model.devices) { device in
            SettingsRow(
                device.name ?? device.id, description: L("treadmill_rssi", String(device.rssi)),
                action: { model.connect(device) }
            ) {
                if let badge = TreadmillFormat.badge(device) {
                    Text(badge).font(AppFont.strong(14))
                }
            }
        }
    }

    /// The live values and what can be changed: on a treadmill the heart rate range, else the resistance.
    @ViewBuilder private var connectedCards: some View {
        let state = model.state
        if let kind = state.kind, kind != .treadmill, state.phase == .connected || state.phase == .recording {
            MachineLiveCard(model: model, kind: kind)
                .padding(.horizontal, pageMargin)
            if state.resistance.range != nil || state.resistance.failure == .notSupported {
                ResistanceCard(
                    resistance: state.resistance, reported: state.live.resistanceLevel,
                    change: { model.changeResistance(up: $0) })
                    .padding(.horizontal, pageMargin)
            }
        } else if state.phase == .connected || state.phase == .recording {
            LiveCard(model: model)
                .padding(.horizontal, pageMargin)
            if state.control.machine != nil || state.control.offReason != nil {
                RangeCard(
                    control: state.control, recording: state.phase == .recording,
                    setRange: { model.setRange($0) }, setHolding: { model.setHolding($0) })
                    .padding(.horizontal, pageMargin)
                    .id("range")
            }
        }
    }
}

private struct BluetoothProblem: View {
    @ObservedObject var central: BluetoothCentral
    let scanFailed: Bool

    var body: some View {
        if central.denied {
            Paragraph(L("bluetooth_denied"), color: Palette.danger)
            SecondaryButton(L("open_settings")) { openAppSettings() }
        } else if central.state == .poweredOff {
            Paragraph(L("bluetooth_off"), color: Palette.danger)
        } else if scanFailed {
            Paragraph(L("bluetooth_unavailable"), color: Palette.danger)
        }
    }
}

/// Full width, so that it cannot be missed.
struct WarningBanner: View {
    let text: String

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.title2)
                .accessibilityHidden(true)
            Text(text)
                .font(AppFont.strong(17))
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .foregroundStyle(Palette.danger)
        .padding(16)
        .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(Palette.danger, lineWidth: 2))
        .accessibilityElement(children: .combine)
    }
}

private struct StopBeltBar: View {
    let stop: () -> Void
    /// The second tap of a double one lands on what has just appeared.
    private static let strayTapS = 0.5
    @State private var shownAt = ProcessInfo.processInfo.systemUptime

    var body: some View {
        Button {
            if ProcessInfo.processInfo.systemUptime - shownAt >= Self.strayTapS { stop() }
        } label: {
            Text(L("treadmill_record_stop_belt"))
                .font(AppFont.title(21))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, minHeight: 64)
                .foregroundStyle(Palette.onAction)
                .background(Palette.danger, in: RoundedRectangle(cornerRadius: 16))
                .contentShape(Rectangle())
        }
        .buttonStyle(PlainPressStyle())
        .frame(maxWidth: 640)
        .padding(.horizontal, pageMargin)
        .padding(.vertical, 12)
    }
}
