// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// One set per screen, centred and symmetrical for either wrist; the whole display, only the two lists scroll.
struct WorkoutScreen: View {
    /// How far a finger goes sideways to change screen, and how much more than up or down.
    private static let swipeWidth: CGFloat = 45

    let state: WorkoutScreenState
    let shown: WatchScreen
    /// The rows of the list of the workout, while it is shown.
    let exercises: [ListRow]
    /// Nil without routines.
    let routine: RoutineScreenState?
    let canGoBack: Bool
    let actions: WorkoutActions
    let moves: ScreenMoves
    /// Wrist down.
    let dimmed: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// Goes back to false also when the system takes the touch away.
    @GestureState private var dragging = false
    /// The set whose numbers were asked for during its rest.
    @State private var numbersSetId: String?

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
        .simultaneousGesture(swipe, including: canGoOn || goesBack ? .all : .subviews)
        .accessibilityAction(.escape) { if goesBack { moves.back() } }
        .environment(\.openExercises, canGoOn ? moves.openExercises : nil)
        .introduces(state.set, hidden: dimmed || shown != .workout)
    }

    private var goesBack: Bool { !dimmed && (state.hasWorkout ? state.canFinish || shown == .exercises : canGoBack) }
    /// To the list of the exercises.
    private var canGoOn: Bool { !dimmed && state.hasWorkout && shown == .workout }

    private var swipe: some Gesture {
        DragGesture(minimumDistance: 15)
            .updating($dragging) { _, dragging, _ in dragging = true }
            .onChanged { drag in
                if abs(drag.translation.width) > abs(drag.translation.height) { SwipeGuard.began() }
            }
            .onEnded { drag in
                let (width, height) = (drag.translation.width, abs(drag.translation.height))
                guard abs(width) >= Self.swipeWidth && abs(width) > 2 * height else { return }
                if width > 0 {
                    if goesBack { moves.back() }
                } else if canGoOn {
                    moves.openExercises()
                }
            }
    }

    private func content(_ metrics: Metrics) -> some View {
        ZStack(alignment: .topLeading) {
            if let rest = state.set?.rest, rest.leftS > 0 {
                // With the wrist down, once a second is all the display draws.
                let flows = !dimmed && !reduceMotion
                EdgeRing(fraction: flows ? rest.fractionAhead : rest.fraction, cornerRadius: metrics.cornerRadius,
                         dimmed: dimmed, flows: flows)
            } else if let cardio = state.set?.cardio, let ring = cardio.ring, shown == .workout {
                EdgeRing(fraction: ring, cornerRadius: metrics.cornerRadius, dimmed: dimmed,
                         color: cardio.reached ? Palette.ok : Palette.text)
            }
            // When the wrist comes up the screen fades in, while the ring stays as it is. A rest keeps its places too.
            ZStack(alignment: .topLeading) {
                if dimmed, let set = state.set, showsRest(set, numbersSetId: nil) {
                    DimmedRest(set: set, metrics: metrics)
                        .transition(.asymmetric(insertion: .identity, removal: .opacity))
                } else if dimmed {
                    DimmedView(state: state, routine: routine, metrics: metrics)
                        .transition(.identity)
                } else {
                    screen(metrics)
                        .transition(.asymmetric(insertion: .opacity, removal: .identity))
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .animation(dimmed || reduceMotion ? nil : .easeOut(duration: 0.25), value: dimmed)
            // The screen of cardio draws its own: only it knows whether the question is open.
            if dimmed || shown != .workout || state.set?.cardio == nil {
                HeartLine(state: state, metrics: metrics, coversLarge: shown != .workout, besideArrow: shown == .exercises && !dimmed)
            }
            if !dimmed && (shown == .exercises || canGoBack && (shown == .list || shown == .routine)) {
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
        case .exercises:
            ExerciseList(state: state, rows: exercises, metrics: metrics)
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
                TimedSetView(state: state, set: set, metrics: metrics, actions: actions, numbersSetId: $numbersSetId)
            } else {
                SetView(state: state, set: set, metrics: metrics, actions: actions, numbersSetId: $numbersSetId)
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
