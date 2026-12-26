// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// A label with its value as written.
struct MachineValue: Identifiable {
    /// The key of the text.
    let label: String
    let value: String
    var note: String?

    var id: String { label }
}

/// The values of a machine other than a treadmill: only what it has sent.
enum MachineValues {
    static func live(_ live: LiveTreadmill, _ kind: MachineKind) -> [MachineValue] {
        var values: [MachineValue] = []
        if live.heartSeen {
            values.append(MachineValue(
                label: "treadmill_hr",
                value: TreadmillFormat.value("treadmill_bpm", live.heartRateBpm.map(Double.init), decimals: 0),
                note: live.heartSource.map { TreadmillFormat.source($0, kind) }))
        }
        if let cadence = live.cadencePerMin { values.append(whole(cadenceLabel(kind), "machine_per_min", cadence)) }
        if let power = live.powerW { values.append(whole("machine_power", "machine_watts", Double(power))) }
        if let speed = live.speedMps {
            values.append(kind == .rower
                ? MachineValue(label: "machine_pace", value: TreadmillFormat.pace(speed))
                : MachineValue(label: "treadmill_speed_label", value: TreadmillFormat.speed(speed)))
        }
        if let distance = live.distanceM {
            values.append(MachineValue(label: "treadmill_dist", value: TreadmillFormat.distance(distance)))
        }
        if let level = live.resistanceLevel {
            values.append(MachineValue(label: "machine_resistance", value: TreadmillFormat.level(level)))
        }
        return values
    }

    static func summary(_ s: CardioSummary, _ kind: MachineKind) -> [MachineValue] {
        var values = [MachineValue(label: "treadmill_time", value: TreadmillFormat.duration(s.durationS))]
        if let distance = s.distanceM {
            values.append(MachineValue(label: "treadmill_dist", value: TreadmillFormat.distance(distance)))
        }
        let rower = kind == .rower
        let written: (Double) -> String = { rower ? TreadmillFormat.pace($0) : TreadmillFormat.speed($0) }
        if let speed = s.avgSpeedMps {
            values.append(MachineValue(
                label: rower ? "machine_avg_pace" : "treadmill_avg_speed", value: written(speed)))
        }
        if let speed = s.maxSpeedMps {
            values.append(MachineValue(
                label: rower ? "machine_best_pace" : "treadmill_max_speed", value: written(speed)))
        }
        let rest: [(String, String, Double?)] = [
            ("machine_avg_cadence", "machine_per_min", s.avgCadencePerMin),
            ("machine_avg_power", "machine_watts", s.avgPowerW),
            ("machine_max_power", "machine_watts", s.maxPowerW),
            ("treadmill_avg_hr", "treadmill_bpm", s.avgHrBpm),
            ("treadmill_max_hr", "treadmill_bpm", s.maxHrBpm),
            ("treadmill_energy_label", "treadmill_kcal", s.energyKcal.map(Double.init)),
        ]
        return values + rest.compactMap { label, pattern, value in value.map { whole(label, pattern, $0) } }
    }

    private static func whole(_ label: String, _ pattern: String, _ value: Double) -> MachineValue {
        MachineValue(label: label, value: TreadmillFormat.value(pattern, value, decimals: 0))
    }

    private static func cadenceLabel(_ kind: MachineKind) -> String {
        switch kind {
        case .rower: "machine_cadence_rower"
        case .elliptical, .climber: "machine_cadence_steps"
        case .bike, .treadmill: "machine_cadence_bike"
        }
    }
}

/// Only what the machine has sent on this connection; the time while recording.
struct MachineLiveCard: View {
    @ObservedObject var model: TreadmillModel
    let kind: MachineKind

    var body: some View {
        let values = MachineValues.live(model.state.live, kind)
        if model.state.startedElapsedMs != nil || !values.isEmpty {
            Panel {
                if let started = model.state.startedElapsedMs {
                    TimelineView(.periodic(from: .now, by: 0.5)) { _ in
                        BigValue(
                            label: "treadmill_time",
                            value: TreadmillFormat.duration(max(model.elapsedMs - started, 0) / 1000))
                    }
                }
                ForEach(Array(stride(from: 0, to: values.count, by: 2)), id: \.self) { first in
                    Pair {
                        ForEach(values[first..<min(first + 2, values.count)]) { value in
                            BigValue(label: value.label, value: value.value, note: value.note)
                        }
                    }
                }
            }
        }
    }
}

/// Two buttons and the level the machine reports.
struct ResistanceCard: View {
    let resistance: ResistanceState
    let reported: Double?
    let change: (_ up: Bool) -> Void

    var body: some View {
        Panel {
            Text(L("machine_resistance")).font(AppFont.strong(17))
            if resistance.range != nil {
                RangeStepper(
                    label: L("machine_level"), value: reported.map(TreadmillFormat.level) ?? "-",
                    minus: { change(false) }, plus: { change(true) })
                    .disabled(resistance.busy)
            }
            if let failure { Paragraph(L(failure), color: Palette.danger) }
        }
    }

    private var failure: String? {
        switch resistance.failure {
        case .notSupported: "machine_resistance_unsupported"
        case .refused: "machine_resistance_refused"
        case .noAnswer: "machine_resistance_no_answer"
        case .accepted, nil: nil
        }
    }
}
