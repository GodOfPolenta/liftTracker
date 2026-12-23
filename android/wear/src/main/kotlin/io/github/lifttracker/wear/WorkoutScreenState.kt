// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.WatchView
import io.github.lifttracker.core.watch.WatchWorkout

/** How long the button offers to undo, and how long it ignores taps after a confirmation. */
const val UNDO_WINDOW_MS = 4_000L
const val TAP_GUARD_MS = 800L

/** How old a heart rate may be and still be shown or sent as the current one. */
const val HEART_FRESH_MS = 10_000L

private const val MS_PER_S = 1_000L

/** `sets[].type` of a warm-up set in the snapshot. */
private const val WARMUP_TYPE = "warmup"

enum class UndoButton {
    /** Nothing to undo: the button confirms. */
    NONE,

    /** Shown, but a tap does nothing yet. */
    LOCKED,
    READY,
}

/** The running rest in whole seconds; [leftS] 0 means it has ended. */
data class RestCountdown(
    val leftS: Long,
    val totalS: Long,
) {
    val fraction: Float get() = if (totalS > 0) leftS.toFloat() / totalS else 0f
}

/** The set to do, ready to draw. */
data class SetToDo(
    val workoutId: String,
    val setId: String,
    val exercise: String,
    val label: String,
    val warmup: Boolean,
    val target: String?,
    val weighted: Boolean,
    val loadLabel: String,
    val repsLabel: String,
    val load: Double?,
    val reps: Int?,
    val loadOptions: List<Double?>,
    val repsOptions: List<Int?>,
    val rest: RestCountdown?,
    /** The reps the watch counted for this set, or null. */
    val counted: Int? = null,
    /** The person turned the reps of this set by hand. */
    val turned: Boolean = false,
    /** What the reps wheel and the ambient screen show. */
    val shownReps: Int? = reps,
    /** What the load wheel and the ambient screen show. */
    val shownLoad: Double? = load,
    /** The exercise is counted in reps: a set is not confirmed without them. */
    val countsReps: Boolean = false,
    /** The exercise has no reps: none are shown. */
    val noReps: Boolean = false,
) {
    fun missingReps(picked: Int?): Boolean = countsReps && picked == null
}

/** Everything the workout screen draws. */
data class WorkoutScreenState(
    val hasWorkout: Boolean,
    /** Null with a workout when every set is done. */
    val set: SetToDo?,
    val connected: Boolean,
    val undo: UndoButton,
    val permissionMissing: Boolean = false,
    val error: String? = null,
    /** The current heart rate, or null without a fresh reading. */
    val bpm: Int? = null,
    /** Measuring, but nothing was read for too long: the strap is likely loose. */
    val heartMissing: Boolean = false,
)

fun undoButton(
    confirmation: Confirmation?,
    view: WatchView?,
    nowElapsedMs: Long,
): UndoButton {
    if (confirmation == null || view == null || confirmation.workoutId != view.workout.id) return UndoButton.NONE
    // The phone or an earlier tap may have unticked it already.
    if (view.workout.sets.none { it.id == confirmation.setId && it.done }) return UndoButton.NONE
    val since = nowElapsedMs - confirmation.atElapsedMs
    return when {
        since >= UNDO_WINDOW_MS -> UndoButton.NONE
        since < TAP_GUARD_MS -> UndoButton.LOCKED
        else -> UndoButton.READY
    }
}

fun workoutScreenState(
    state: WorkoutState,
    nowMs: Long,
    nowElapsedMs: Long,
): WorkoutScreenState =
    WorkoutScreenState(
        hasWorkout = state.view != null,
        set = state.view?.let { setToDo(it, nowMs, state.counted, state.turned, state.turnedLoad) },
        connected = state.connected,
        undo = undoButton(state.confirmation, state.view, nowElapsedMs),
        permissionMissing = state.permissionMissing,
        error = state.error,
        bpm = state.heart?.takeIf { state.view != null && nowElapsedMs - it.atElapsedMs < HEART_FRESH_MS }?.bpm,
        heartMissing = heartMissing(state, nowElapsedMs),
    )

/** Counted from the last reading, or from when measuring began if that is later. */
private fun heartMissing(
    state: WorkoutState,
    nowElapsedMs: Long,
): Boolean {
    val since = state.measuringSinceElapsedMs
    if (state.view == null || since == null) return false
    return nowElapsedMs - maxOf(since, state.heart?.atElapsedMs ?: since) >= HEART_FRESH_MS
}

private fun setToDo(
    view: WatchView,
    nowMs: Long,
    countedReps: CountedReps?,
    turnedReps: TurnedReps?,
    turnedLoad: TurnedLoad?,
): SetToDo? {
    val set = view.current?.let(view.workout.sets::get) ?: return null
    val exercise = view.workout.exercises[set.ex]
    val rest =
        view.restEndMs?.let { end ->
            val leftS = ((end - nowMs).coerceAtLeast(0) + MS_PER_S - 1) / MS_PER_S
            RestCountdown(leftS, maxOf(view.restS.toLong(), leftS))
        }
    val counted = countedReps?.takeIf { it.setId == set.id }?.reps
    val turned = turnedReps?.takeIf { it.setId == set.id }
    val shownReps =
        when {
            turned == null -> counted ?: set.reps
            turned.planned == set.reps -> turned.reps
            else -> set.reps
        }
    val loadOptions = WatchWorkout.loadOptions(WatchWorkout.loadsOf(view.workout, set), set.load)
    val handLoad = turnedLoad?.takeIf { it.setId == set.id && it.planned == set.load && it.load in loadOptions }
    return SetToDo(
        workoutId = view.workout.id,
        setId = set.id,
        exercise = exercise.name,
        label = set.label,
        warmup = set.type == WARMUP_TYPE,
        target = set.target,
        weighted = exercise.weighted,
        loadLabel = exercise.loadLabel,
        repsLabel = exercise.repsLabel,
        load = set.load,
        reps = set.reps,
        loadOptions = loadOptions,
        repsOptions = WatchWorkout.repsOptions(set.reps, counted),
        rest = rest,
        counted = counted,
        turned = turned != null,
        shownReps = shownReps,
        shownLoad = if (handLoad != null) handLoad.load else set.load,
        countsReps = exercise.count,
        noReps = exercise.noReps,
    )
}
