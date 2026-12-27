// SPDX-License-Identifier: AGPL-3.0-or-later
#if DEBUG
import Foundation
import LiftTrackerCore
import SwiftUI

/// Screens with made up workouts, for the screenshots: launch argument `-demo <name>`.
enum Demo {
    static var requested: String? {
        UserDefaults.standard.string(forKey: "demo")
    }
}

struct DemoView: View {
    let name: String

    var body: some View {
        if name == "more" {
            MoreList(testMode: .constant(false), permission: .asked, allow: {})
        } else if name == "stop" {
            GeometryReader { full in
                StopQuestion(metrics: Metrics(size: full.size, safeTop: 28), onStop: {}, onGoOn: {})
            }
            .ignoresSafeArea()
        } else {
            let now = Int64(Date().timeIntervalSince1970 * 1000)
            WorkoutScreen(
                state: workoutScreenState(DemoWorkout.state(name, nowMs: now), nowMs: now, nowElapsedMs: 100_000),
                actions: WorkoutActions(confirm: { _, _, _ in }, undo: {}, start: { _ in }, cancel: { _ in },
                                        turnedReps: { _ in }, turnedLoad: { _ in }, more: {}),
                dimmed: name.hasPrefix("dimmed")
            )
        }
    }
}
#endif
