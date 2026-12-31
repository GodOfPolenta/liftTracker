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
            let stored = DemoWorkout.state(name, nowMs: now)
            let state = workoutScreenState(stored, nowMs: now, nowElapsedMs: 100_000)
            let nav = RoutineNav(listOpen: name == "list" || name == "picked", picked: name == "picked" ? "c" : nil)
            let routine = routineScreenState(stored.routines, begun: [], date: "2026-12-30", nav: nav)
            WorkoutScreen(
                state: state,
                shown: watchScreen(state, asked: name == "finish" || name == "delete",
                                   exercises: name.hasPrefix("exercises"), routine: routine == nil ? nil : nav),
                exercises: stored.view.map(WatchList.rows) ?? [],
                routine: routine,
                canGoBack: nav.back() != nil,
                actions: WorkoutActions(confirm: { _, _, _ in }, undo: {}, start: { _ in }, cancel: { _ in },
                                        turnedReps: { _ in }, turnedLoad: { _ in }, more: {}, begin: { _ in }, end: { _ in }, leaveSaved: {}),
                moves: ScreenMoves(pick: { _ in }, openList: {}, back: {}, openExercises: {}, goOn: {}),
                dimmed: name.hasPrefix("dimmed")
            )
        }
    }
}
#endif
