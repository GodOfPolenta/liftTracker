// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// A set held for a time: the goal, the seconds to get into position, then the time counting up.
struct TimedSetView: View {
    let state: WorkoutScreenState
    let set: SetToDo
    let metrics: Metrics
    let actions: WorkoutActions
    /// The set whose numbers were asked for during its rest.
    @Binding var numbersSetId: String?

    @FocusState private var focus: WheelField?

    var body: some View {
        VStack(spacing: 3) {
            VStack(spacing: 0) {
                Color.clear.frame(height: metrics.topBand)
                SetHeader(set: set, metrics: metrics, hint: state.hint, resting: resting)
            }
            VStack(spacing: 3) {
                RestOrNumbers(set: set, metrics: metrics, resting: resting, asked: $numbersSetId) {
                    middle
                        .padding(.horizontal, metrics.side)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                if let next = set.next { ThenLine(next: next, metrics: metrics) }
            }
            .givesWayToPicture()
            button
        }
    }

    private var resting: Bool { showsRest(set, numbersSetId: numbersSetId) }

    @ViewBuilder
    private var middle: some View {
        if let timer = set.timer {
            big(timer.leadS > 0 ? String(timer.leadS) : Strings.clock(timer.heldS), size: metrics.bigDigits)
        } else if set.weighted {
            HStack(spacing: 6) {
                LoadWheel(set: set, metrics: metrics, focus: $focus, onTurn: actions.turnedLoad)
                big(goal, size: metrics.digits).frame(maxWidth: .infinity)
            }
            .task {
                // The turn of the crown that brought the wheel back, or sent the icon away, does not change it.
                try? await Task.sleep(for: .milliseconds(restFadeMs))
                if !Task.isCancelled { focus = .load }
            }
        } else {
            big(goal, size: metrics.bigDigits)
        }
    }

    private var goal: String {
        self.set.goalS.map { Strings.clock(Int64($0)) } ?? Strings.noValue
    }

    private func big(_ text: String, size: CGFloat) -> some View {
        Text(text)
            .font(Metrics.title(size))
            .lineLimit(1)
            .minimumScaleFactor(0.5)
    }

    @ViewBuilder
    private var button: some View {
        if let timer = set.timer {
            if timer.leadS > 0 {
                BottomButton(face: .word(Strings.text("workout_cancel")), quiet: true, metrics: metrics) {
                    if !timer.locked { actions.cancel(set.setId) }
                }
            } else {
                BottomButton(face: .word(Strings.text("workout_stop")), metrics: metrics) {
                    actions.confirm(set.shownLoad, set.reps, set.setId)
                }
            }
        } else if state.undo != .none {
            ConfirmButton(undo: state.undo, metrics: metrics, onConfirm: {}, onUndo: actions.undo)
        } else {
            BottomButton(face: .word(Strings.text("workout_start")), metrics: metrics) {
                actions.start(set.setId)
            }
        }
    }
}
