// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// Wrist down: grey on black, nothing to press. The rest and a running time count here too.
struct DimmedView: View {
    let state: WorkoutScreenState
    let routine: RoutineScreenState?
    let metrics: Metrics

    var body: some View {
        VStack(spacing: 1) {
            if let set = state.set, let cardio = set.cardio, set.rest?.leftS ?? 0 <= 0 {
                self.cardio(set, cardio)
            } else if let set = state.set {
                content(set)
            } else {
                // The same order as with the wrist up.
                if !state.hasWorkout, state.ended == .none, let line = routine?.face.line {
                    Text(line).font(Metrics.text(metrics.status)).lineLimit(1).minimumScaleFactor(0.7)
                }
                Text(title)
                    .font(Metrics.title(metrics.name))
                    .lineLimit(3)
            }
        }
        .multilineTextAlignment(.center)
        .foregroundStyle(Palette.muted)
        .padding(.horizontal, metrics.side + 6)
        .padding(.top, metrics.topBand)
        .padding(.bottom, 8)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var title: String {
        if state.hasWorkout { return Strings.text(state.canFinish ? "complete_all" : "workout_complete") }
        if state.ended == .saved { return Strings.text("saved_title") }
        return routine?.face.name ?? Strings.text("routines_none")
    }

    @ViewBuilder
    private func content(_ set: SetToDo) -> some View {
        // The place in the group stands here, so that the name keeps its two lines.
        Text([set.place, set.label, set.targetText(showsGoal: true)].compactMap { $0 }.joined(separator: " · "))
            .font(Metrics.text(metrics.status))
            .lineLimit(1)
        if let group = set.group, set.place == nil {
            Text(group).font(Metrics.text(metrics.group)).lineLimit(1)
        }
        Text(set.exercise)
            .font(Metrics.title(metrics.name))
            .lineLimit(2)
        if let values = set.valuesText(size: metrics.digits * 0.85) {
            // The numbers count more than their units.
            ViewThatFits(in: .horizontal) {
                values.lineLimit(1)
                if let bare = set.valuesText(size: metrics.digits * 0.85, units: false) {
                    bare.lineLimit(1).minimumScaleFactor(0.5)
                }
            }
        }
        if let timer = set.timer {
            big(timer.leadS > 0 ? String(timer.leadS) : Strings.clock(timer.heldS), size: metrics.digits)
        }
        if let rest = set.rest {
            big(rest.text, size: metrics.digits)
        }
    }

    /// The heart rate and the minutes or the distance.
    @ViewBuilder
    private func cardio(_ set: SetToDo, _ cardio: CardioState) -> some View {
        if cardio.reached || set.label != "1/1" {
            Text(cardio.reached ? Strings.text("workout_goal_reached") : set.label)
                .font(Metrics.text(metrics.status))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        Text(set.exercise)
            .font(Metrics.title(metrics.name))
            .lineLimit(2)
        if let bpm = state.largeBpm { HeartNumber(bpm: bpm, size: metrics.cardioDigits) }
        if let line = cardio.dimmedText { Text(line).font(Metrics.text(metrics.status)).lineLimit(1) }
    }

    private func big(_ text: String, size: CGFloat) -> some View {
        Text(text)
            .font(Metrics.title(size))
            .lineLimit(1)
            .minimumScaleFactor(0.5)
    }
}
