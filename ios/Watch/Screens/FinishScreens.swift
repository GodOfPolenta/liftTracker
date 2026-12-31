// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// "Finish the workout?", or without a set done "Delete the workout?". "Go on" is where the check mark was.
/// Without an answer it goes on.
struct FinishQuestion: View {
    let state: WorkoutScreenState
    let metrics: Metrics
    let onFinish: @MainActor () -> Void
    let onGoOn: @MainActor () -> Void

    @State private var asked = ContinuousClock.now

    private var delete: Bool { state.doneSets == 0 }

    var body: some View {
        VStack(spacing: 2) {
            Color.clear.frame(height: metrics.topBand)
            TitleAndText(
                title: Strings.text(delete ? "delete_question" : "finish_question"),
                text: delete ? Strings.text("delete_no_sets")
                    : Strings.count("finish_sets_done", state.doneSets, state.totalSets),
                metrics: metrics)
            finishButton
                .frame(maxHeight: .infinity)
            BottomButton(face: .word(Strings.text("workout_go_on")), metrics: metrics, action: onGoOn)
        }
        .task {
            try? await Task.sleep(for: .milliseconds(stopQuestionMs))
            if !Task.isCancelled { onGoOn() }
        }
    }

    private var finishButton: some View {
        Button {
            // Close to where the finger just was: a touch at once does nothing.
            if asked.duration(to: .now) >= .milliseconds(tapGuardMs) { SwipeGuard.tap(onFinish) }
        } label: {
            Text(Strings.text(delete ? "delete_confirm" : "finish_and_save"))
                .font(Metrics.title(metrics.name))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .padding(.horizontal, 12)
                .frame(width: metrics.size.width * 0.72, height: 44)
                .background(Palette.panel, in: Capsule())
                .foregroundStyle(delete ? Palette.danger : Palette.text)
                .contentShape(Capsule())
        }
        .buttonStyle(PressedStyle())
    }
}

/// Every set done, on a workout the watch can finish. The undo of the last set comes first.
struct CompleteView: View {
    let state: WorkoutScreenState
    let metrics: Metrics
    let onUndo: @MainActor () -> Void
    let onFinish: @MainActor () -> Void

    var body: some View {
        VStack(spacing: 4) {
            TitleAndText(title: Strings.text("complete_all"), text: sets, metrics: metrics)
                .offersExercises()
                .frame(maxHeight: .infinity)
            if state.undo != .none {
                ConfirmButton(undo: state.undo, metrics: metrics, onConfirm: {}, onUndo: onUndo)
            } else {
                GuardedButton(title: Strings.text("complete_finish"), metrics: metrics, action: onFinish)
            }
        }
        .padding(.top, metrics.topBand)
        .frame(maxWidth: .infinity)
    }

    private var sets: String {
        state.trainedMin.map { Strings.count("complete_sets_in_minutes", state.totalSets, $0) }
            ?? Strings.count("complete_sets", state.totalSets, 0)
    }
}

/// The finished workout is on the watch only: said until the phone has it.
struct SavedView: View {
    let metrics: Metrics
    let onClose: @MainActor () -> Void

    var body: some View {
        VStack(spacing: 4) {
            TitleAndText(title: Strings.text("saved_title"), text: Strings.text("saved_text"), metrics: metrics)
                .frame(maxHeight: .infinity)
            GuardedButton(title: Strings.text("saved_close"), metrics: metrics, action: onClose)
        }
        .padding(.top, metrics.topBand)
        .frame(maxWidth: .infinity)
    }
}

private struct TitleAndText: View {
    let title: String
    let text: String
    let metrics: Metrics

    var body: some View {
        VStack(spacing: 2) {
            Text(title)
                .font(Metrics.title(metrics.name))
                .lineLimit(2)
                .minimumScaleFactor(0.8)
            Text(text)
                .font(Metrics.text(metrics.label + 1))
                .foregroundStyle(Palette.muted)
                .minimumScaleFactor(0.7)
        }
        .multilineTextAlignment(.center)
        .padding(.horizontal, metrics.side + 2)
        .accessibilityElement(children: .combine)
    }
}
