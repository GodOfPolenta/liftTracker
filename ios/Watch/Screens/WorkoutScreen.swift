// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// One set per screen, centred and symmetrical for either wrist; the whole display, only the list of routines scrolls.
struct WorkoutScreen: View {
    /// How far a finger goes to the right to go back, and how much more than up or down.
    private static let swipeWidth: CGFloat = 45

    let state: WorkoutScreenState
    let shown: WatchScreen
    /// Nil without routines.
    let routine: RoutineScreenState?
    let canGoBack: Bool
    let actions: WorkoutActions
    let moves: ScreenMoves
    /// Wrist down.
    let dimmed: Bool
    /// Goes back to false also when the system takes the touch away.
    @GestureState private var dragging = false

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
        .contentShape(Rectangle())
        .onChange(of: dragging) { _, now in if !now { SwipeGuard.ended() } }
        .simultaneousGesture(swipeBack, including: swipes ? .all : .subviews)
        .accessibilityAction(.escape) { if swipes { moves.back() } }
    }

    private var swipes: Bool { !dimmed && (state.hasWorkout ? state.canFinish : canGoBack) }

    private var swipeBack: some Gesture {
        DragGesture(minimumDistance: 15)
            .updating($dragging) { _, dragging, _ in dragging = true }
            .onChanged { drag in
                if abs(drag.translation.width) > abs(drag.translation.height) { SwipeGuard.began() }
            }
            .onEnded { drag in
                let (width, height) = (drag.translation.width, abs(drag.translation.height))
                if width >= Self.swipeWidth && width > 2 * height { moves.back() }
            }
    }

    private func content(_ metrics: Metrics) -> some View {
        ZStack(alignment: .topLeading) {
            if let rest = state.set?.rest, rest.leftS > 0 {
                EdgeRing(fraction: rest.fraction, cornerRadius: metrics.cornerRadius, dimmed: dimmed)
            } else if let cardio = state.set?.cardio, let ring = cardio.ring, shown == .workout {
                EdgeRing(fraction: ring, cornerRadius: metrics.cornerRadius, dimmed: dimmed,
                         color: cardio.reached ? Palette.ok : Palette.text)
            }
            if dimmed {
                DimmedView(state: state, routine: routine, metrics: metrics)
            } else {
                screen(metrics)
            }
            // The screen of cardio draws its own: only it knows whether the question is open.
            if dimmed || shown != .workout || state.set?.cardio == nil {
                HeartLine(state: state, metrics: metrics, coversLarge: shown == .question)
            }
            if canGoBack && !dimmed && (shown == .list || shown == .routine) {
                BackButton(metrics: metrics, action: moves.back)
            }
        }
    }

    @ViewBuilder
    private func screen(_ metrics: Metrics) -> some View {
        switch shown {
        case .question:
            FinishQuestion(state: state, metrics: metrics, onFinish: end, onGoOn: moves.goOn)
        case .workout:
            workout(metrics)
        case .blank:
            Color.clear
        case .saved:
            SavedView(metrics: metrics, onClose: actions.leaveSaved)
        case .list:
            if let routine { RoutineList(routine: routine, metrics: metrics, onPick: moves.pick, onMore: actions.more) }
        case .routine:
            if let routine {
                RoutineHome(routine: routine, metrics: metrics, onStart: actions.begin, onOthers: moves.openList,
                            onMore: actions.more)
                    // Another routine is another screen: its button waits a moment again.
                    .id(routine.face.name)
            }
        case .noRoutines:
            NoRoutines(metrics: metrics, onMore: actions.more)
        }
    }

    @ViewBuilder
    private func workout(_ metrics: Metrics) -> some View {
        if let set = state.set {
            if let cardio = set.cardio {
                CardioSetView(state: state, set: set, cardio: cardio, metrics: metrics, actions: actions)
            } else if set.timed {
                TimedSetView(state: state, set: set, metrics: metrics, actions: actions)
            } else {
                SetView(state: state, set: set, metrics: metrics, actions: actions)
            }
        } else if state.hasWorkout && state.canFinish {
            CompleteView(state: state, metrics: metrics, onUndo: actions.undo, onFinish: end)
        } else {
            MessageView(state: state, metrics: metrics, actions: actions)
        }
    }

    private func end() {
        if let id = state.workoutId { actions.end(id) }
        moves.goOn()
    }
}
