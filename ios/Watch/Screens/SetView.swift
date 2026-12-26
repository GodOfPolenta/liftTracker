// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// A set done by reps: two wheels and the button.
struct SetView: View {
    let state: WorkoutScreenState
    let set: SetToDo
    let metrics: Metrics
    let actions: WorkoutActions

    @FocusState private var focus: WheelField?

    var body: some View {
        VStack(spacing: 3) {
            VStack(spacing: 0) {
                Color.clear.frame(height: metrics.topBand)
                SetHeader(set: set, metrics: metrics)
            }
            HStack(spacing: 6) {
                if set.weighted {
                    LoadWheel(set: set, metrics: metrics, focus: $focus, onTurn: actions.turnedLoad)
                }
                if !set.noReps {
                    ValueWheel(
                        field: .reps,
                        label: set.repsLabel,
                        texts: set.repsOptions.map(Strings.reps),
                        index: set.repsOptions.firstIndex(of: set.shownReps) ?? 0,
                        metrics: metrics,
                        focus: $focus
                    ) { actions.turnedReps(set.repsOptions[$0]) }
                }
            }
            .padding(.horizontal, metrics.side)
            .frame(maxHeight: .infinity)
            ConfirmButton(undo: state.undo, metrics: metrics, onConfirm: confirm, onUndo: actions.undo)
        }
        .onAppear(perform: chooseFocus)
        .onChange(of: set.setId) { _, _ in chooseFocus() }
    }

    /// Keeps the wheel chosen before, when this set has it.
    private func chooseFocus() {
        Task { @MainActor in
            if focus == .load && set.weighted { return }
            if focus == .reps && !set.noReps { return }
            focus = set.weighted ? .load : (set.noReps ? nil : .reps)
        }
    }

    private func confirm() {
        let load = set.weighted ? set.shownLoad : set.load
        let reps = set.noReps ? set.reps : set.shownReps
        // Without reps the set would be empty: the reps wheel is chosen instead.
        if set.missingReps(reps) {
            focus = .reps
        } else {
            actions.confirm(load, reps, set.setId)
        }
    }
}

struct LoadWheel: View {
    let set: SetToDo
    let metrics: Metrics
    var focus: FocusState<WheelField?>.Binding
    let onTurn: @MainActor (Double?) -> Void

    var body: some View {
        ValueWheel(
            field: .load,
            label: set.loadLabel,
            texts: set.loadOptions.map(Strings.load),
            index: set.loadOptions.firstIndex(of: set.shownLoad) ?? 0,
            metrics: metrics,
            focus: focus
        ) { onTurn(set.loadOptions[$0]) }
    }
}
