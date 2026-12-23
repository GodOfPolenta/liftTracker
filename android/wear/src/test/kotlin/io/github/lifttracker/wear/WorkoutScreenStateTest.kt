// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.SnapshotExercise
import io.github.lifttracker.core.watch.SnapshotSet
import io.github.lifttracker.core.watch.SnapshotWorkout
import io.github.lifttracker.core.watch.WatchView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WorkoutScreenStateTest {
    private val sets =
        listOf(
            SnapshotSet("a", 0, "1/2", "normal", null, 20.0, 10, 90, true),
            SnapshotSet("b", 0, "2/2", "normal", "8–10", 20.0, 10, 90, false),
        )
    private val workout =
        SnapshotWorkout(
            "w",
            "Push",
            null,
            emptyList(),
            listOf(SnapshotExercise("Press", true, "kg", "reps", null)),
            sets,
        )
    private val view = WatchView(workout, 1, 100_000L, 90, "a")
    private val confirmation = Confirmation("w", "a", 1_000L)

    @Test
    fun theButtonIsLockedThenUndoesThenConfirmsAgain() {
        assertEquals(UndoButton.LOCKED, undoButton(confirmation, view, 1_000L + TAP_GUARD_MS - 1))
        assertEquals(UndoButton.READY, undoButton(confirmation, view, 1_000L + TAP_GUARD_MS))
        assertEquals(UndoButton.NONE, undoButton(confirmation, view, 1_000L + UNDO_WINDOW_MS))
        assertEquals(UndoButton.NONE, undoButton(Confirmation("w", "b", 1_000L), view, 2_000L))
        assertEquals(UndoButton.NONE, undoButton(Confirmation("old", "a", 1_000L), view, 2_000L))
    }

    /** `docs/design.md`: a second tap within 0.7 s does nothing. */
    @Test
    fun aSecondTapCannotConfirmTheNextSetForAtLeast700Ms() {
        assertEquals(UndoButton.LOCKED, undoButton(confirmation, view, 1_000L + 700L))
    }

    @Test
    fun aWarmUpSetIsMarked() {
        val warmup = view.copy(workout = workout.copy(sets = listOf(sets[0], sets[1].copy(type = "warmup"))))
        assertEquals(true, workoutScreenState(WorkoutState(view = warmup), 0, 0).set?.warmup)
        assertEquals(false, workoutScreenState(WorkoutState(view = view), 0, 0).set?.warmup)
    }

    @Test
    fun theRestCountsDownInWholeSecondsAndStaysAtZero() {
        val state = WorkoutState(view = view)
        assertEquals(RestCountdown(61, 90), workoutScreenState(state, 39_500L, 0).set?.rest)
        assertEquals(RestCountdown(0, 90), workoutScreenState(state, 200_000L, 0).set?.rest)
        assertEquals(RestCountdown(100, 100), workoutScreenState(state, 0, 0).set?.rest)
    }

    @Test
    fun theCountFillsInTheRepsOfItsSetOnly() {
        val plain = workoutScreenState(WorkoutState(view = view), 0, 0).set!!
        assertEquals(10, plain.shownReps)
        assertNull(plain.counted)
        val counted = workoutScreenState(WorkoutState(view = view, counted = CountedReps("b", 120)), 0, 0).set!!
        assertEquals(10, counted.reps)
        assertEquals(120, counted.shownReps)
        assertEquals(120, counted.counted)
        assertEquals(120, counted.repsOptions.last())
        assertEquals(plain.load, counted.load)
        assertEquals(plain.loadOptions, counted.loadOptions)
        val other = workoutScreenState(WorkoutState(view = view, counted = CountedReps("a", 8)), 0, 0).set
        assertEquals(plain, other)
    }

    @Test
    fun aCountNoLongerMovesRepsTurnedByHand() {
        val state = WorkoutState(view = view, counted = CountedReps("b", 8), turned = TurnedReps("b", 10, 11))
        val set = workoutScreenState(state, 0, 0).set!!
        assertEquals(11, set.shownReps)
        assertEquals(8, set.counted)
        assertEquals(true, set.turned)
        // The phone changed the planned reps: its value is shown, still not the count.
        val replaced = workoutScreenState(state.copy(turned = TurnedReps("b", 12, 11)), 0, 0).set!!
        assertEquals(10, replaced.shownReps)
        val elsewhere = workoutScreenState(state.copy(turned = TurnedReps("a", 10, 11)), 0, 0).set!!
        assertEquals(8, elsewhere.shownReps)
        assertEquals(false, elsewhere.turned)
    }

    @Test
    fun noSetToDoWhenAllAreDone() {
        val state = workoutScreenState(WorkoutState(view = view.copy(current = null)), 0, 0)
        assertNull(state.set)
        assertEquals(true, state.hasWorkout)
    }

    @Test
    fun theHeartRateIsShownOnlyWhileFresh() {
        val state = WorkoutState(view = view, heart = HeartReading(128, 1_000L))
        assertEquals(128, workoutScreenState(state, 0, 1_000L + HEART_FRESH_MS - 1).bpm)
        assertNull(workoutScreenState(state, 0, 1_000L + HEART_FRESH_MS).bpm)
        assertNull(workoutScreenState(state.copy(view = null), 0, 1_000L).bpm)
    }
}
