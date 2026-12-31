// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.EventQueue
import io.github.lifttracker.core.watch.SnapshotExercise
import io.github.lifttracker.core.watch.SnapshotSet
import io.github.lifttracker.core.watch.SnapshotWorkout
import io.github.lifttracker.core.watch.WatchView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FinishScreensTest {
    private val workout =
        SnapshotWorkout(
            "w",
            "Push",
            null,
            emptyList(),
            listOf(SnapshotExercise("Press", true, "kg", "reps", null)),
            listOf(
                SnapshotSet("a", 0, "1/2", "warmup", null, 20.0, 10, 0, true),
                SnapshotSet("b", 0, "2/2", "normal", null, 20.0, 10, 0, false),
            ),
            startedMs = 60_000L,
        )
    private val view = WatchView(workout, 1, null, 0, "a")
    private val ended = EndedHere("w", seq = 2, deleted = false, waitUntilElapsedMs = 3_000L)

    private fun state(
        view: WatchView?,
        state: WorkoutState = WorkoutState(),
        elapsed: Long = 0,
    ) = workoutScreenState(state.copy(view = view), 60_000L + 58 * 60_000L, elapsed)

    @Test
    fun finishingIsOfferedForTheOwnWorkoutOrWhenTheWebAppKnowsIt() {
        assertEquals(false, state(view).canFinish)
        assertEquals(true, state(view.copy(own = true)).canFinish)
        assertEquals(true, state(view.copy(workout = workout.copy(canEnd = true))).canFinish)
        assertEquals(false, state(null).canFinish)
    }

    @Test
    fun theQuestionCountsWarmUpsAndTheTimeIsKnownOnlyWithAStart() {
        assertEquals(1, state(view).doneSets)
        assertEquals(2, state(view).totalSets)
        assertEquals(58L, state(view).trainedMin)
        assertNull(state(view.copy(workout = workout.copy(startedMs = null))).trainedMin)
    }

    @Test
    fun theHintStaysSixSecondsAndTheButtonWaitsAfterABegin() {
        val own = view.copy(own = true)
        val shown = WorkoutState(hintAtElapsedMs = 1_000L, begunAtElapsedMs = 1_000L)
        assertEquals(true, state(own, shown, 1_000L + HINT_MS - 1).hint)
        assertEquals(false, state(own, shown, 1_000L + HINT_MS).hint)
        assertEquals(false, state(view, shown, 1_000L).hint)
        assertEquals(true, state(own, shown, 1_000L + TAP_GUARD_MS - 1).justBegun)
        assertEquals(false, state(own, shown, 1_000L + TAP_GUARD_MS).justBegun)
        assertEquals(false, state(own).justBegun)
    }

    @Test
    fun theFinishButtonsTakeNoTapAtFirst() {
        assertEquals(false, finishTakesTap(TAP_GUARD_MS - 1))
        assertEquals(true, finishTakesTap(TAP_GUARD_MS))
    }

    @Test
    fun thePhoneIsWaitedForBeforeSayingItIsKeptOnTheWatch() {
        assertEquals(EndedScreen.WAITING, endedScreen(ended, false, 2_999L))
        assertEquals(EndedScreen.SAVED, endedScreen(ended, false, 3_000L))
        assertEquals(EndedScreen.NONE, endedScreen(ended.copy(acked = true), false, 3_000L))
        assertEquals(EndedScreen.NONE, endedScreen(ended.copy(deleted = true), false, 3_000L))
        assertEquals(EndedScreen.NONE, endedScreen(ended, true, 3_000L))
        assertEquals(EndedScreen.NONE, endedScreen(null, false, 3_000L))
    }

    /** Nothing else may change meanwhile: the state itself has to. */
    @Test
    fun theWaitForThePhoneEndsWithTheClock() {
        val done = WorkoutState(ended = ended)
        assertEquals(EndedScreen.WAITING, state(null, done, 2_999L).ended)
        assertEquals(EndedScreen.SAVED, state(null, done, 3_000L).ended)
    }

    @Test
    fun theEndIsAcknowledgedWhenItLeavesTheQueue() {
        val queue = EventQueue().done("w", "a", null, null, 1).end("w", 2)
        assertEquals(false, ended.acknowledged(queue.acknowledge(1)).acked)
        assertEquals(true, ended.acknowledged(queue.acknowledge(2)).acked)
    }

    @Test
    fun theScreenClosesForAWorkoutEndedOnThePhoneAndForOneThePhoneHas() {
        assertEquals(true, closesScreen("w", null, null))
        assertEquals(false, closesScreen(null, null, null))
        assertEquals(false, closesScreen("w", "w", null))
        assertEquals(false, closesScreen("w", null, ended))
        assertEquals(false, closesScreen(null, null, ended))
        assertEquals(true, closesScreen(null, null, ended.copy(acked = true)))
        assertEquals(false, closesScreen("w", null, ended.copy(deleted = true, acked = true)))
        assertEquals(true, closesScreen("x", null, ended))
    }
}
