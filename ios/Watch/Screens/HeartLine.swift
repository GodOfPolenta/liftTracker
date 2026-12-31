// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// Heart rate at the top left, across from the system clock, with a dot when the phone is gone. It takes no
/// room from the set, and the middle of the screen stays symmetrical. Not said again beside a large heart rate.
struct HeartLine: View {
    let state: WorkoutScreenState
    let metrics: Metrics
    /// Something else covers the large heart rate.
    var coversLarge = false
    /// The arrow to go back stands in the corner.
    var besideArrow = false

    var body: some View {
        HStack(spacing: 4) {
            if (coversLarge || state.largeBpm == nil) && (state.bpm != nil || state.heartMissing) {
                Text(text)
                    .font(Metrics.text(metrics.status - 1))
                    .foregroundStyle(Palette.muted)
                    .lineLimit(1)
                    .accessibilityLabel(description)
            }
            if state.hasWorkout && !state.connected {
                Circle()
                    .fill(Palette.danger)
                    .frame(width: 6, height: 6)
                    .accessibilityLabel(Strings.text("workout_not_connected"))
            }
        }
        // Clear of the rounded corner.
        .padding(.leading, metrics.cornerRadius * 0.6 + (besideArrow ? 17 : 0))
        .frame(height: metrics.topBand)
        .allowsHitTesting(false)
    }

    private var text: String {
        state.bpm.map { Strings.format("workout_bpm", $0) } ?? Strings.text("workout_bpm_missing")
    }

    private var description: String {
        state.bpm.map { Strings.format("workout_bpm_description", $0) }
            ?? Strings.text("workout_bpm_missing_description")
    }
}
