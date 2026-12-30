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
    /// The set for which "Stop the recording?" is open.
    @State private var asking: String?

    var body: some View {
        if set.recording && asking == set.setId {
            StopQuestion(
                metrics: metrics,
                onStop: {
                    asking = nil
                    actions.confirm(load, reps, set.setId)
                },
                onGoOn: { asking = nil })
        } else {
            wheels
        }
    }

    private var wheels: some View {
        VStack(spacing: 3) {
            VStack(spacing: 0) {
                Color.clear.frame(height: metrics.topBand)
                SetHeader(set: set, metrics: metrics, hint: state.hint)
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

    private var load: Double? { self.set.weighted ? set.shownLoad : set.load }
    private var reps: Int? { self.set.noReps ? set.reps : set.shownReps }

    private func confirm() {
        switch set.checkTap(reps) {
        // The reps wheel is chosen instead.
        case .pickReps: focus = .reps
        case .askStop: asking = set.setId
        case .confirm: actions.confirm(load, reps, set.setId)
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
