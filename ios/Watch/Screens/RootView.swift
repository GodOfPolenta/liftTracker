// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The workout screen, drawn again when something changes and when a visible second does.
struct RootView: View {
    @ObservedObject var model: WatchModel
    @Environment(\.isLuminanceReduced) private var dimmed
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        // Read, so that every change of the workout draws this again.
        let _ = model.revision
        let view = model.controller.state.view
        TimelineView(SecondSchedule(restEndMs: view?.restEndMs, startedMs: WatchWorkout.running(view)?.startedMs)) { _ in
            WorkoutScreen(state: model.controller.screenState(), actions: model.actions, dimmed: dimmed)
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
        }
    }
}
