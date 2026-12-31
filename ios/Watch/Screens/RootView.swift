// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The screen of the watch app, drawn again when something changes and when a visible second does.
struct RootView: View {
    @ObservedObject var model: WatchModel
    @Environment(\.isLuminanceReduced) private var dimmed
    @Environment(\.scenePhase) private var scenePhase
    @State private var nav = RoutineNav()
    /// The workout whose question on finishing is open.
    @State private var asking: String?
    /// The list of the exercises, while it is open.
    @State private var exercises: ListOpening?

    var body: some View {
        // Read, so that every change of the workout draws this again.
        let _ = model.revision
        let view = model.controller.state.view
        let startedMs = WatchWorkout.running(view)?.startedMs
        let cardio = WatchWorkout.cardioRuns(view)
        TimelineView(SecondSchedule(restEndMs: cardio ? nil : view?.restEndMs, startedMs: cardio ? nil : startedMs,
                                    cardioStartedMs: cardio ? startedMs : nil)) { _ in
            screen
        }
        .sheet(isPresented: $model.showsMore) {
            MoreView(model: model)
        }
        .onChange(of: scenePhase, initial: true) { _, phase in
            model.scenePhaseChanged(phase)
            model.screenChanged(on: phase == .active && !dimmed)
        }
        .onChange(of: dimmed) { _, reduced in
            model.screenChanged(on: scenePhase == .active && !reduced)
            if reduced { asking = nil }
        }
        .onChange(of: view?.workout.id, initial: true) { _, _ in
            nav = RoutineNav()
            asking = nil
            exercises = nil
            showHint()
        }
        // With the wrist down nobody reads it.
        .onChange(of: [view?.canFinish == true, dimmed]) { _, _ in showHint() }
    }

    private var screen: some View {
        let state = model.controller.screenState()
        let stored = model.controller.state
        // What was picked from an older list is picked again, never replaced by another routine.
        let place = nav.within(stored.routines)
        let routine = routineScreenState(stored.routines, begun: stored.begun, date: localDay(Date()), nav: place)
        let open = exercises?.at(stored.view, dimmed: dimmed, nowMs: Int64(Date().timeIntervalSince1970 * 1000))
        let shown = watchScreen(state, asked: asking != nil && asking == state.workoutId, exercises: open != nil,
                                routine: routine == nil ? nil : place)
        return WorkoutScreen(state: state, shown: shown, exercises: shown == .exercises ? stored.view.map(WatchList.rows) ?? [] : [],
                             routine: routine, canGoBack: place.back() != nil,
                             actions: model.actions, moves: moves(place), dimmed: dimmed)
            .onChange(of: open) { _, now in
                guard exercises != nil else { return }
                if now == nil { SwipeGuard.screenLeft() }
                exercises = now
            }
    }

    private func moves(_ place: RoutineNav) -> ScreenMoves {
        ScreenMoves(
            pick: { nav = place.pick($0) },
            openList: { nav = place.openList() },
            back: { goBack(place) },
            openExercises: openExercises,
            goOn: { asking = nil }
        )
    }

    private func goBack(_ place: RoutineNav) {
        if exercises != nil {
            exercises = nil
        } else if let view = model.controller.state.view {
            guard view.canFinish else { return }
            asking = asking == nil ? view.workout.id : nil
            model.controller.finishAsked()
        } else {
            nav = place.back() ?? place
        }
    }

    private func openExercises() {
        guard let view = model.controller.state.view else { return }
        exercises = ListOpening(view, nowMs: Int64(Date().timeIntervalSince1970 * 1000))
        model.controller.listOpened()
    }

    private func showHint() {
        if !dimmed { model.controller.showHint() }
    }
}
