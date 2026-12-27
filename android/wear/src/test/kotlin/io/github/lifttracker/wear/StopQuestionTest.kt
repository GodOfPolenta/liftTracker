// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.SnapshotExercise
import io.github.lifttracker.core.watch.SnapshotSet
import io.github.lifttracker.core.watch.SnapshotWorkout
import io.github.lifttracker.core.watch.WatchView
import org.junit.Assert.assertEquals
import org.junit.Test

/** A set being recorded on a machine is asked about before it is confirmed. */
class StopQuestionTest {
    private fun set(recording: Boolean): SetToDo {
        val sets = listOf(SnapshotSet("a", 0, "1/1", "normal", null, null, 10, 0, false, recording = recording))
        val exercise = SnapshotExercise("Treadmill", false, "", "reps", null)
        val workout = SnapshotWorkout("w", "Cardio", null, emptyList(), listOf(exercise), sets)
        return workoutScreenState(WorkoutState(view = WatchView(workout, 0, null, 0, null)), 0, 0).set!!
    }

    @Test
    fun aRecordedSetAsksBeforeConfirming() {
        assertEquals(CheckTap.ASK_STOP, set(recording = true).checkTap(10))
        assertEquals(CheckTap.PICK_REPS, set(recording = true).checkTap(null))
        assertEquals(CheckTap.ASK_STOP, set(recording = true).copy(noReps = true).checkTap(null))
        assertEquals(CheckTap.CONFIRM, set(recording = false).checkTap(10))
    }

    @Test
    fun stopTakesNoTapAtFirst() {
        assertEquals(false, stopTakesTap(TAP_GUARD_MS - 1))
        assertEquals(true, stopTakesTap(TAP_GUARD_MS))
    }
}
