// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.SnapshotExercise
import io.github.lifttracker.core.watch.SnapshotSet
import io.github.lifttracker.core.watch.SnapshotWorkout
import io.github.lifttracker.core.watch.WatchView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The screen of a set held for a time. */
class WorkoutTimerStateTest {
    private val first = SnapshotSet("a", 0, "1/2", "normal", null, null, null, 60, true)
    private val second = SnapshotSet("b", 0, "2/2", "normal", null, null, null, 60, false)
    private val plank = SnapshotExercise("Plank", false, "", "", null, noReps = true, timed = true)
    private val workout = SnapshotWorkout("w", "Core", null, emptyList(), listOf(plank), listOf(first, second))

    private fun view(
        startedMs: Long?,
        goalS: Int? = 45,
    ) = WatchView(
        workout.copy(sets = listOf(first, second.copy(goalS = goalS, startedMs = startedMs))),
        1,
        null,
        0,
        "a",
    )

    private fun timed(
        startedMs: Long?,
        nowMs: Long,
        goalS: Int? = 45,
    ): SetToDo = workoutScreenState(WorkoutState(view = view(startedMs, goalS)), nowMs, 0).set!!

    @Test
    fun aTimedSetShowsTheGoalThenTheSecondsToTheStartThenTheTimeHeld() {
        val idle = timed(null, 0)
        assertEquals(listOf(true, 45, null), listOf(idle.timed, idle.goalS, idle.timer))
        assertNull(timed(null, 0, goalS = null).goalS)
        assertEquals(HeldTimer(5, 0, true, true), timed(105_000L, 100_000L).timer)
        assertEquals(HeldTimer(1, 0, false, true), timed(105_000L, 104_999L).timer)
        assertEquals(HeldTimer(0, 0, false, true), timed(105_000L, 105_000L).timer)
        assertEquals(HeldTimer(0, 61, false, true), timed(105_000L, 166_900L).timer)
        assertEquals(false, timed(105_000L, 105_000L + TIMER_AWAKE_MS).timer?.keepScreenOn)
    }

    @Test
    fun aSecondTapRightAfterStartDoesNothing() {
        assertEquals(true, timed(105_000L, 100_000L + TAP_GUARD_MS - 1).timer?.locked)
        assertEquals(false, timed(105_000L, 100_000L + TAP_GUARD_MS).timer?.locked)
    }

    @Test
    fun whileATimeRunsTheButtonIsNotUndo() {
        assertEquals(UndoButton.NONE, undoButton(Confirmation("w", "a", 1_000L), view(5_000L), 2_000L))
    }

    @Test
    fun `a running time changes at each whole second, for ten minutes`() {
        assertEquals(1_000L, nextTimerChangeMs(5_000L, 0L))
        assertEquals(400L, nextTimerChangeMs(5_000L, 600L))
        assertEquals(1_000L, nextTimerChangeMs(5_000L, 5_000L))
        assertEquals(750L, nextTimerChangeMs(5_000L, 6_250L))
        assertNull(nextTimerChangeMs(5_000L, 5_000L + TIMER_AWAKE_MS))
        assertNull(nextTimerChangeMs(null, 0L))
    }
}
