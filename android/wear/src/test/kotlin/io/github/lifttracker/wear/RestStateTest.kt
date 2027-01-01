// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.SnapshotExercise
import io.github.lifttracker.core.watch.SnapshotSet
import io.github.lifttracker.core.watch.SnapshotWorkout
import io.github.lifttracker.core.watch.WatchView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RestStateTest {
    private val press = SnapshotExercise("Press", true, "kg", "reps", null, icon = "bench-press")
    private val plank = SnapshotExercise("Plank", false, "", "", null, timed = true)
    private val set = SnapshotSet("a", 0, "1/1", "normal", null, 20.0, 10, 90, false)
    private val held = SnapshotSet("a", 0, "1/1", "normal", null, null, null, 90, false, goalS = 60)

    /** The set to do half a minute before the rest ends, unless [nowMs] says otherwise. */
    private fun shown(
        exercise: SnapshotExercise = press,
        todo: SnapshotSet = set,
        nowMs: Long = 70_000L,
        numbers: String? = null,
    ): Boolean {
        val workout = SnapshotWorkout("w", "Push", null, emptyList(), listOf(exercise), listOf(todo))
        val state = WorkoutState(view = WatchView(workout, 0, 100_000L, 90, null), numbersSetId = numbers)
        return workoutScreenState(state, nowMs, 0).set!!.resting
    }

    @Test
    fun theRestIsShownWhileItRunsUntilTheNumbersAreAskedFor() {
        assertTrue(shown())
        assertFalse(shown(nowMs = 100_000L))
        assertFalse(shown(numbers = "a"))
        assertTrue(shown(numbers = "other"))
    }

    @Test
    fun aMissingValueLeavesTheNumbersToChoose() {
        assertFalse(shown(todo = set.copy(load = null)))
        assertFalse(shown(todo = set.copy(reps = null)))
        // Without a load of its own, only the reps are needed.
        assertTrue(shown(press.copy(weighted = false), set.copy(load = null)))
    }

    @Test
    fun aTimedSetNeedsItsGoalAndItsLoadAndIsNotRunning() {
        assertTrue(shown(plank, held))
        assertFalse(shown(plank, held.copy(goalS = null)))
        assertFalse(shown(plank, held.copy(startedMs = 69_000L)))
        assertFalse(shown(plank.copy(weighted = true), held))
        assertTrue(shown(plank.copy(weighted = true), held.copy(load = 10.0)))
    }

    @Test
    fun nothingToSayOrCardioLeavesTheScreenAsItIs() {
        assertFalse(shown(press.copy(weighted = false, noReps = true)))
        assertFalse(shown(SnapshotExercise("Run", false, "", "", null, cardio = true), held))
    }

    @Test
    fun theRestComesBackAfterEightSecondsUntouchedButNotWithAScreenReader() {
        assertEquals(NUMBERS_STAY_MS, restReturnsInMs(0, screenReader = false))
        assertEquals(1_000L, restReturnsInMs(7_000L, screenReader = false))
        assertEquals(0L, restReturnsInMs(9_000L, screenReader = false))
        assertNull(restReturnsInMs(0, screenReader = true))
    }

    @Test
    fun theRestIsGoneBeforeTheNumbersCome() {
        assertEquals(1f, restAlpha(1f), 0.001f)
        assertEquals(0f, numbersAlpha(1f), 0f)
        assertEquals(0f, restAlpha(0.6f), 0.001f)
        assertEquals(0f, numbersAlpha(0.6f), 0.001f)
        assertEquals(1f, numbersAlpha(0f), 0.001f)
    }

    @Test
    fun theFirstTurnOfTheCrownOnlyBringsBackTheNumbers() {
        assertTrue(swallowsTurn(resting = true, sinceOpenedMs = null))
        assertTrue(swallowsTurn(resting = false, sinceOpenedMs = REST_FADE_MS - 1L))
        assertFalse(swallowsTurn(resting = false, sinceOpenedMs = REST_FADE_MS.toLong()))
        assertFalse(swallowsTurn(resting = false, sinceOpenedMs = null))
    }

    @Test
    fun theTimeIsAsLargeAsTheRoomAllows() {
        val heights = listOf(48f, 42f, 36f)
        assertEquals(0, restTimeSize(room = 60f, heights))
        assertEquals(0, restTimeSize(room = 48f, heights))
        assertEquals(1, restTimeSize(room = 47f, heights))
        assertEquals(2, restTimeSize(room = 36f, heights))
        // None fits: the smallest.
        assertEquals(2, restTimeSize(room = 20f, heights))
    }

    @Test
    fun theRingOfTheRestFlowsBetweenTheSeconds() {
        val rest = RestCountdown(leftS = 61, totalS = 90, endMs = 100_000L)
        assertEquals(0.5f, rest.fractionAt(55_000L), 0.0001f)
        assertEquals(0.49f, rest.fractionAt(55_900L), 0.0001f)
        assertEquals(1f, rest.fractionAt(0L), 0f)
        assertEquals(0f, rest.fractionAt(100_500L), 0f)
    }
}
