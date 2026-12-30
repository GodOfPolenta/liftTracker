// SPDX-License-Identifier: AGPL-3.0-or-later

/// What the workout screen can ask for.
struct WorkoutActions {
    var confirm: @MainActor (_ load: Double?, _ reps: Int?, _ setId: String) -> Void
    var undo: @MainActor () -> Void
    var start: @MainActor (_ setId: String) -> Void
    var cancel: @MainActor (_ setId: String) -> Void
    var turnedReps: @MainActor (Int?) -> Void
    var turnedLoad: @MainActor (Double?) -> Void
    var more: @MainActor () -> Void
    /// Starts the prepared workout with this id.
    var begin: @MainActor (_ id: String) -> Void
    /// Finishes the workout, or deletes it without a set done.
    var end: @MainActor (_ workoutId: String) -> Void
    var leaveSaved: @MainActor () -> Void
}
