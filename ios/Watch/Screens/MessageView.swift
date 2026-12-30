// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// All sets done on a workout only the phone can finish, or something not allowed.
struct MessageView: View {
    let state: WorkoutScreenState
    let metrics: Metrics
    let actions: WorkoutActions

    var body: some View {
        VStack(spacing: 6) {
            Text(Strings.text(state.hasWorkout ? "workout_complete" : "workout_permission"))
                .font(Metrics.title(metrics.name + 1))
                .lineLimit(4)
                .minimumScaleFactor(0.7)
                .multilineTextAlignment(.center)
                .padding(.horizontal, metrics.side + 6)
                .frame(maxHeight: .infinity)
            if state.undo != .none {
                ConfirmButton(undo: state.undo, metrics: metrics, onConfirm: {}, onUndo: actions.undo)
            } else if !state.hasWorkout {
                SmallButton(title: Strings.text("workout_more"), metrics: metrics, action: actions.more)
                    .padding(.bottom, metrics.buttonBottom)
            }
        }
        .padding(.top, metrics.topBand)
        .frame(maxWidth: .infinity)
    }
}
