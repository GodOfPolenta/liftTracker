// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.SnapshotExercise
import io.github.lifttracker.core.watch.SnapshotSet
import io.github.lifttracker.core.watch.SnapshotWorkout
import io.github.lifttracker.core.watch.WatchView
import org.junit.Assert.assertEquals
import org.junit.Test

class DimmedRestTest {
    private val press = SnapshotExercise("Press", true, "kg", "reps", null)
    private val set = SnapshotSet("a", 0, "1/1", "normal", null, 20.0, 10, 90, false)

    private fun inPlace(
        todo: SnapshotSet = set,
        nowMs: Long = 70_000L,
        numbers: String? = null,
    ): Boolean {
        val workout = SnapshotWorkout("w", "Push", null, emptyList(), listOf(press), listOf(todo))
        val state = WorkoutState(view = WatchView(workout, 0, 100_000L, 90, null), numbersSetId = numbers)
        return dimsInPlace(workoutScreenState(state, nowMs, 0).set!!)
    }

    @Test
    fun aRestKeepsItsPlacesWithTheWristDown() {
        assertEquals(true, inPlace())
        // The numbers that had been asked for cannot be changed there.
        assertEquals(true, inPlace(numbers = "a"))
        assertEquals(false, inPlace(nowMs = 100_000L))
        assertEquals(false, inPlace(set.copy(load = null)))
    }
}
