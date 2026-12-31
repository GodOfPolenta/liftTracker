// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// "Stop the recording?" in the place of the set: "Stop" in the middle, "Go on" where the check mark was.
/// Without an answer it goes on.
struct StopQuestion: View {
    let metrics: Metrics
    let onStop: @MainActor () -> Void
    let onGoOn: @MainActor () -> Void

    @State private var asked = ContinuousClock.now

    var body: some View {
        VStack(spacing: 4) {
            Color.clear.frame(height: metrics.topBand)
            Text(Strings.text("workout_stop_recording"))
                .font(Metrics.title(metrics.name))
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(0.8)
                .padding(.horizontal, metrics.side)
            stopButton
                .frame(maxHeight: .infinity)
            BottomButton(face: .word(Strings.text("workout_go_on")), plain: true, metrics: metrics, action: onGoOn)
        }
        .task {
            try? await Task.sleep(for: .milliseconds(stopQuestionMs))
            if !Task.isCancelled { onGoOn() }
        }
    }

    private var stopButton: some View {
        Button {
            // Close to where the finger just was: a second touch at once does nothing.
            if asked.duration(to: .now) >= .milliseconds(tapGuardMs) { SwipeGuard.tap(onStop) }
        } label: {
            Text(Strings.text("workout_stop"))
                .font(Metrics.title(metrics.name + 2))
                .lineLimit(1)
                .frame(width: metrics.size.width * 0.56, height: metrics.buttonHeight)
                .background(Palette.danger, in: Capsule())
                .foregroundStyle(Palette.onAction)
                .contentShape(Capsule())
        }
        .buttonStyle(PressedStyle())
    }
}
