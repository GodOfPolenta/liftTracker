// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.SnapshotExercise
import io.github.lifttracker.core.watch.SnapshotSet
import io.github.lifttracker.core.watch.SnapshotWorkout
import io.github.lifttracker.core.watch.WatchView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Rest, buttons and ambient mode of a set of a cardio exercise. */
class CardioScreenRulesTest {
    private val run =
        SnapshotExercise("Run", false, "", "", null, noReps = true, cardio = true, distanceLabel = "km")
    private val done = SnapshotSet("a", 0, "1/2", "normal", null, null, null, 60, true)
    private val set = SnapshotSet("b", 0, "2/2", "normal", null, null, null, 60, false, goalS = 1_800)
    private val workout = SnapshotWorkout("w", "Cardio", null, emptyList(), listOf(run), listOf(done, set))

    private fun view(
        current: SnapshotSet,
        restEndMs: Long? = null,
    ) = WatchView(workout.copy(sets = listOf(done, current)), 1, restEndMs, if (restEndMs == null) 0 else 60, "a")

    private fun screen(
        current: SnapshotSet,
        nowMs: Long = 0,
        restEndMs: Long? = null,
    ) = workoutScreenState(WorkoutState(view = view(current, restEndMs)), nowMs, 0).set!!

    private fun cardio(
        current: SnapshotSet,
        nowMs: Long = 0,
    ) = screen(current, nowMs).cardio!!

    @Test
    fun `the button that stops takes no second tap right after the start`() {
        val tapped = set.copy(startedMs = 100_000L)
        assertEquals(true, cardio(tapped, 100_000L + TAP_GUARD_MS - 1).locked)
        assertEquals(false, cardio(tapped, 100_000L + TAP_GUARD_MS).locked)
        assertEquals(false, cardio(tapped.copy(recording = true), 100_001L).locked)
    }

    @Test
    fun `a rest runs as for any set`() {
        val resting = screen(set, nowMs = 10_000L, restEndMs = 60_000L)
        assertEquals(RestCountdown(50, 60, 60_000L), resting.rest)
        assertEquals(false, resting.cardio?.running)
        assertEquals(0L, screen(set, nowMs = 61_000L, restEndMs = 60_000L).rest?.leftS)
    }

    @Test
    fun `the heart rate that is not read is said`() {
        val state = WorkoutState(view = view(set), measuringSinceElapsedMs = 0)
        val shown = workoutScreenState(state, 0, HEART_FRESH_MS)
        assertEquals(listOf(null, true), listOf(shown.bpm, shown.heartMissing))
    }

    @Test
    fun `while a recorded set runs the button is not undo`() {
        val confirmed = Confirmation("w", "a", 1_000L)
        assertEquals(UndoButton.READY, undoButton(confirmed, view(set), 2_000L))
        assertEquals(UndoButton.NONE, undoButton(confirmed, view(set.copy(recording = true)), 2_000L))
    }

    @Test
    fun `a running cardio set is not counted second by second with the wrist down`() {
        assertEquals(null to null, ambientCounting(view(set.copy(startedMs = 5L))))
        assertEquals(null to null, ambientCounting(view(set.copy(recording = true), restEndMs = 9L)))
        assertEquals(9L to null, ambientCounting(view(set, restEndMs = 9L)))
        assertNull(screen(set.copy(startedMs = 5L), 10L).timer)
    }

    @Test
    fun `an older phone app sends no cardio and nothing changes`() {
        val press = SnapshotExercise("Press", true, "kg", "reps", null)
        val old = view(set.copy(goalS = null)).let { it.copy(workout = it.workout.copy(exercises = listOf(press))) }
        val shown = workoutScreenState(WorkoutState(view = old), 0, 0).set!!
        assertEquals(listOf(null, false, false), listOf(shown.cardio, shown.noReps, shown.timed))
    }
}
