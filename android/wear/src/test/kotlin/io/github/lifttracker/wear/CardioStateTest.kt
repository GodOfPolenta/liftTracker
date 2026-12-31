// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.SnapshotExercise
import io.github.lifttracker.core.watch.SnapshotSet
import io.github.lifttracker.core.watch.SnapshotWorkout
import io.github.lifttracker.core.watch.WatchView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The screen of a set of a cardio exercise. */
class CardioStateTest {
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
    fun `before the start there is the goal and the empty track`() {
        val idle = cardio(set)
        assertEquals(
            listOf(false, null, 1_800, 0f, false),
            idle.run { listOf(running, elapsedS, goalS, ring, reached) },
        )
        assertNull(cardio(set.copy(goalS = null)).ring)
        // No distance before a recording: no ring either.
        val far = cardio(set.copy(goalS = null, goalM = 3_000.0))
        assertEquals(listOf(3_000.0, null), listOf(far.goalM, far.ring))
    }

    @Test
    fun `while running the ring fills, and stays full once reached`() {
        val running = set.copy(startedMs = 100_000L)
        val half = cardio(running, 1_000_000L)
        assertEquals(listOf(true, 900L, 0.5f, false), half.run { listOf(this.running, elapsedS, ring, reached) })
        val over = cardio(running, 1_920_000L)
        assertEquals(listOf(1_820L, 1f, true), over.run { listOf(elapsedS, ring, reached) })
    }

    @Test
    fun `a distance goal fills with the distance`() {
        val far = set.copy(goalS = null, goalM = 3_000.0, recording = true, startedMs = 1_000L, distanceM = 1_500.0)
        assertEquals(listOf(0.5f, 1_500.0), cardio(far, 2_000L).run { listOf(ring, distanceM) })
        assertEquals(true, cardio(far.copy(distanceM = 3_000.0), 2_000L).reached)
        assertNull(cardio(far.copy(distanceM = null), 2_000L).ring)
    }

    @Test
    fun `without a goal there is no ring`() {
        val free = cardio(set.copy(goalS = null, startedMs = 1_000L), 61_000L)
        assertEquals(listOf(60L, null, null), free.run { listOf(elapsedS, goalS, ring) })
    }

    @Test
    fun `a recording without its start runs, with no time`() {
        val old = cardio(set.copy(recording = true), 5_000L)
        assertEquals(listOf(true, null, null, false), old.run { listOf(running, elapsedS, ring, locked) })
    }
}
