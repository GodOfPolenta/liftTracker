// SPDX-License-Identifier: AGPL-3.0-or-later

/// Moves between the screens around the workout: they change nothing in it.
struct ScreenMoves {
    var pick: @MainActor (_ id: String) -> Void
    var openList: @MainActor () -> Void
    /// The swipe to the right, or the arrow at the top.
    var back: @MainActor () -> Void
    /// The swipe to the left during a workout.
    var openExercises: @MainActor () -> Void
    /// Leaves the question on finishing.
    var goOn: @MainActor () -> Void
}
