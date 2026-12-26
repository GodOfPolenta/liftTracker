// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// Without a set to do: no workout, all done, or something not allowed.
struct MessageView: View {
    let state: WorkoutScreenState
    let metrics: Metrics
    let actions: WorkoutActions

    var body: some View {
        VStack(spacing: 6) {
            VStack(spacing: 6) {
                Text(message)
                    .font(Metrics.title(metrics.name + 1))
                    .lineLimit(4)
                    .minimumScaleFactor(0.7)
                if !state.hasWorkout && !state.permissionMissing {
                    Text(state.error ?? Strings.text(state.connected ? "workout_connected" : "workout_waiting"))
                        .font(Metrics.text(metrics.status - 1))
                        .foregroundStyle(Palette.muted)
                        .lineLimit(2)
                        .minimumScaleFactor(0.7)
                }
            }
            .multilineTextAlignment(.center)
            .padding(.horizontal, metrics.side + 6)
            .frame(maxHeight: .infinity)
            if state.undo != .none {
                ConfirmButton(undo: state.undo, metrics: metrics, onConfirm: {}, onUndo: actions.undo)
            } else if !state.hasWorkout {
                more
            }
        }
        .padding(.top, metrics.topBand)
        .frame(maxWidth: .infinity)
    }

    private var message: String {
        if state.hasWorkout { return Strings.text("workout_complete") }
        return Strings.text(state.permissionMissing ? "workout_permission" : "workout_none")
    }

    /// Drawn small; what can be tapped is 44 high.
    private var more: some View {
        Button(action: { actions.more() }) {
            Text(Strings.text("workout_more"))
                .font(Metrics.text(metrics.status))
                .padding(.horizontal, 18)
                .frame(height: 32)
                .background(Palette.panel, in: Capsule())
                .frame(minWidth: 88, minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.bottom, metrics.buttonBottom)
    }
}
