// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// One set per screen, centred and symmetrical for either wrist; the whole display, nothing scrolls.
struct WorkoutScreen: View {
    let state: WorkoutScreenState
    let actions: WorkoutActions
    /// Wrist down.
    let dimmed: Bool

    var body: some View {
        GeometryReader { safe in
            let safeTop = safe.safeAreaInsets.top
            GeometryReader { full in
                content(Metrics(size: full.size, safeTop: safeTop))
                    .frame(width: full.size.width, height: full.size.height)
            }
            // The rest runs along the edge of the display and the button sits at its bottom.
            .ignoresSafeArea()
        }
        .background(Palette.background.ignoresSafeArea())
        .foregroundStyle(Palette.text)
    }

    private func content(_ metrics: Metrics) -> some View {
        ZStack(alignment: .topLeading) {
            if let rest = state.set?.rest, rest.leftS > 0 {
                RestEdge(fraction: rest.fraction, cornerRadius: metrics.cornerRadius, dimmed: dimmed)
            }
            if dimmed {
                DimmedView(state: state, metrics: metrics)
            } else {
                if let set = state.set {
                    if set.timed {
                        TimedSetView(state: state, set: set, metrics: metrics, actions: actions)
                    } else {
                        SetView(state: state, set: set, metrics: metrics, actions: actions)
                    }
                } else {
                    MessageView(state: state, metrics: metrics, actions: actions)
                }
                HeartLine(state: state, metrics: metrics)
            }
        }
    }
}
