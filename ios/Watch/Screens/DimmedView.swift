// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// Wrist down: grey on black, nothing to press. The rest and a running time count here too.
struct DimmedView: View {
    let state: WorkoutScreenState
    let metrics: Metrics

    var body: some View {
        VStack(spacing: 1) {
            if let set = state.set {
                content(set)
            } else {
                Text(Strings.text(state.hasWorkout ? "workout_complete" : "workout_none"))
                    .font(Metrics.title(metrics.name))
            }
        }
        .multilineTextAlignment(.center)
        .foregroundStyle(Palette.muted)
        .padding(.horizontal, metrics.side + 6)
        .padding(.top, metrics.topBand)
        .padding(.bottom, 8)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    @ViewBuilder
    private func content(_ set: SetToDo) -> some View {
        Text([set.label, set.targetText(showsGoal: true)].compactMap { $0 }.joined(separator: " · "))
            .font(Metrics.text(metrics.status))
            .lineLimit(1)
        if let group = set.group {
            Text(group).font(Metrics.text(metrics.group)).lineLimit(1)
        }
        Text(set.exercise)
            .font(Metrics.title(metrics.name))
            .lineLimit(2)
        if let values = values(set) {
            big(values, size: metrics.digits * 0.85)
        }
        if let timer = set.timer {
            big(timer.leadS > 0 ? String(timer.leadS) : Strings.clock(timer.heldS), size: metrics.digits)
        }
        if let rest = set.rest {
            big(rest.text, size: metrics.digits)
        }
        if let bpm = state.bpm {
            Text(Strings.format("workout_bpm", bpm))
                .font(Metrics.text(metrics.label))
                .accessibilityLabel(Strings.format("workout_bpm_description", bpm))
        }
    }

    private func big(_ text: String, size: CGFloat) -> some View {
        Text(text)
            .font(Metrics.title(size))
            .lineLimit(1)
            .minimumScaleFactor(0.5)
    }

    /// Load × reps, or nil for an exercise with neither.
    private func values(_ set: SetToDo) -> String? {
        if set.noReps { return set.weighted ? Strings.load(set.shownLoad) : nil }
        let reps = Strings.reps(set.shownReps)
        return set.weighted ? "\(Strings.load(set.shownLoad)) × \(reps)" : reps
    }
}
