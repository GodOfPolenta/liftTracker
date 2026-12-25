// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// Side by side, or one below the other with very large text.
private struct Pair<Content: View>: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    @ViewBuilder let content: Content

    var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
            : AnyLayout(HStackLayout(alignment: .top, spacing: 8))
        layout { content }
    }
}

private struct BigValue: View {
    let label: String
    let value: String
    var note: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(value).font(AppFont.title(36, relativeTo: .largeTitle))
            Group {
                Text(L(label))
                if let note { Text(note) }
            }
            .font(AppFont.text(14, relativeTo: .subheadline))
            .foregroundStyle(Palette.muted)
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

struct LiveCard: View {
    @ObservedObject var model: TreadmillModel

    var body: some View {
        let live = model.state.live
        Panel {
            if let started = model.state.startedElapsedMs {
                TimelineView(.periodic(from: .now, by: 0.5)) { _ in
                    BigValue(
                        label: "treadmill_time",
                        value: TreadmillFormat.duration(max(model.elapsedMs - started, 0) / 1000))
                }
            }
            Pair {
                BigValue(
                    label: "treadmill_hr",
                    value: TreadmillFormat.value("treadmill_bpm", live.heartRateBpm.map(Double.init), decimals: 0),
                    note: live.heartSource.map(TreadmillFormat.source))
                BigValue(
                    label: "treadmill_incline_label",
                    value: TreadmillFormat.value("treadmill_pct", live.inclinePercent))
            }
            Pair {
                BigValue(
                    label: "treadmill_speed_label",
                    value: TreadmillFormat.value(
                        "treadmill_kmh", live.speedMps.map { $0 * TreadmillFormat.mpsToKmh }))
                BigValue(
                    label: "treadmill_dist",
                    value: TreadmillFormat.value(
                        "treadmill_km", live.distanceM.map { $0 / TreadmillFormat.metresPerKm }, decimals: 2))
            }
        }
    }
}

/// The heart rate range held with the incline.
struct RangeCard: View {
    private static let bpmStep = 5

    let control: RangeState
    let recording: Bool
    let setRange: (HeartRange) -> Void
    let setHolding: (Bool) -> Void

    var body: some View {
        let range = control.range
        Panel {
            HStack {
                title
                AppSwitch(
                    L("treadmill_range_title"),
                    isOn: Binding(get: { control.on }, set: { setHolding($0) }))
                    .disabled(!(control.on || recording && control.machine != nil))
            }
            Paragraph(TreadmillFormat.rangeSentence(control, recording: recording), small: true)
            RangeStepper(
                label: L("treadmill_range_low"), value: L("treadmill_bpm", String(range.lowBpm)),
                minus: { setRange(range.withLow(range.lowBpm - Self.bpmStep)) },
                plus: { setRange(range.withLow(range.lowBpm + Self.bpmStep)) })
            RangeStepper(
                label: L("treadmill_range_high"), value: L("treadmill_bpm", String(range.highBpm)),
                minus: { setRange(range.withHigh(range.highBpm - Self.bpmStep)) },
                plus: { setRange(range.withHigh(range.highBpm + Self.bpmStep)) })
            if let machineMax = control.machine?.maxPercent {
                let shown = min(range.maxInclinePercent, machineMax)
                RangeStepper(
                    label: L("treadmill_range_incline"), value: TreadmillFormat.value("treadmill_pct", shown),
                    minus: { setRange(range.withMaxIncline(shown - 1, machineMaxPercent: machineMax)) },
                    plus: { setRange(range.withMaxIncline(shown + 1, machineMaxPercent: machineMax)) })
            }
        }
    }

    private var title: some View {
        Text(L("treadmill_range_title"))
            .font(AppFont.strong(17))
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityHidden(true)
    }
}

/// A label, minus, the value and plus.
private struct RangeStepper: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let label: String
    let value: String
    let minus: () -> Void
    let plus: () -> Void

    var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
            : AnyLayout(HStackLayout(spacing: 4))
        layout {
            Text(label)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 4) {
                SecondaryButton("−", wide: false, action: minus)
                    .accessibilityLabel(L("treadmill_less", label))
                Text(value)
                    .font(AppFont.title(21))
                    .frame(minWidth: 96)
                SecondaryButton("+", wide: false, action: plus)
                    .accessibilityLabel(L("treadmill_more", label))
            }
        }
    }
}

struct SummaryCard: View {
    let finished: CardioHeader
    let save: () -> Void
    let discard: () -> Void

    var body: some View {
        let s = finished.summary
        Panel {
            Text(L("treadmill_summary")).font(AppFont.strong(17))
            row("treadmill_time", TreadmillFormat.duration(s.durationS))
            row("treadmill_dist", km(s.distanceM))
            row("treadmill_avg_speed", speed(s.avgSpeedMps))
            row("treadmill_max_speed", speed(s.maxSpeedMps))
            row("treadmill_avg_incline", TreadmillFormat.value("treadmill_pct", s.avgInclinePercent))
            row("treadmill_gain", TreadmillFormat.value("treadmill_m", s.elevationGainM, decimals: 0))
            row("treadmill_avg_hr", TreadmillFormat.value("treadmill_bpm", s.avgHrBpm, decimals: 0))
            row("treadmill_max_hr", TreadmillFormat.value("treadmill_bpm", s.maxHrBpm, decimals: 0))
            row("treadmill_energy_label",
                TreadmillFormat.value("treadmill_kcal", s.energyKcal.map(Double.init), decimals: 0))
            PrimaryButton(L("treadmill_confirm_save"), action: save)
            TextAction(L("treadmill_discard"), danger: true, action: discard)
                .frame(maxWidth: .infinity)
        }
    }

    private func km(_ metres: Double?) -> String {
        TreadmillFormat.value("treadmill_km", metres.map { $0 / TreadmillFormat.metresPerKm }, decimals: 2)
    }

    private func speed(_ mps: Double?) -> String {
        TreadmillFormat.value("treadmill_kmh", mps.map { $0 * TreadmillFormat.mpsToKmh })
    }

    private func row(_ label: String, _ value: String) -> some View {
        Pair {
            Text(L(label)).frame(maxWidth: .infinity, alignment: .leading)
            Text(value).font(AppFont.title(21))
        }
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine)
    }
}

struct SavedSessions: View {
    let list: CardioList
    let delete: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(L("treadmill_saved"))
                .font(AppFont.strong(17))
                .accessibilityAddTraits(.isHeader)
            if list.sessions.isEmpty { Paragraph(L("treadmill_none")) }
            if let error = list.error {
                Paragraph(L("treadmill_error", TreadmillFormat.uploadError(error)), color: Palette.danger)
            }
        }
        .padding(.horizontal, pageMargin)
        ForEach(list.sessions, id: \.header.id) { session in
            SettingsRow(date(session), description: details(session)) {
                Button {
                    delete(session.header.id)
                } label: {
                    Image(systemName: "trash")
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(PlainPressStyle())
                .accessibilityLabel(L("treadmill_delete"))
            }
        }
    }

    private func date(_ session: LocalCardio) -> String {
        Date(timeIntervalSince1970: Double(session.header.startedAtMs) / 1000)
            .formatted(date: .abbreviated, time: .shortened)
    }

    private func details(_ session: LocalCardio) -> String {
        let summary = session.header.summary
        let distance = summary.distanceM.map {
            L("treadmill_km", TreadmillFormat.number($0 / TreadmillFormat.metresPerKm, decimals: 2))
        }
        let status = L(session.uploaded ? "treadmill_uploaded" : "treadmill_waiting")
        return [TreadmillFormat.duration(summary.durationS), distance, status]
            .compactMap { $0 }.joined(separator: " · ")
    }
}
