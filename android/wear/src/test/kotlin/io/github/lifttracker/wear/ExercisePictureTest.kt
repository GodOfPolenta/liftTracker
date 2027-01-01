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

class ExercisePictureTest {
    private val press = SnapshotExercise("Press", true, "kg", "reps", null, icon = "bench-press")
    private val row = press.copy(name = "Row", icon = "barbell-row")

    private fun todo(
        id: String,
        ex: Int = 0,
        done: Boolean = false,
        type: String = "normal",
        startedMs: Long? = null,
    ) = SnapshotSet(id, ex, "1/2", type, null, 20.0, 10, 90, done, startedMs = startedMs)

    /** The first set not done, [restLeftS] before the end of its rest; null without a rest. */
    private fun set(
        sets: List<SnapshotSet>,
        exercises: List<SnapshotExercise> = listOf(press, row),
        restLeftS: Long? = null,
    ): SetToDo {
        val workout = SnapshotWorkout("w", "Push", null, emptyList(), exercises, sets)
        val end = restLeftS?.let { it * 1_000 }
        val view = WatchView(workout, sets.indexOfFirst { !it.done }, end, 90, null)
        return workoutScreenState(WorkoutState(view = view), 0, 0).set!!
    }

    private val first = set(listOf(todo("a"), todo("b")))
    private val other = set(listOf(todo("a", done = true), todo("c", ex = 1)))

    @Test
    fun onlyBeforeTheFirstSetOfAnExerciseWarmUpsIncluded() {
        assertEquals("bench-press", first.picture)
        assertNull(set(listOf(todo("w", done = true, type = "warmup"), todo("a"))).picture)
        // A superset: each exercise once, not at every round.
        assertEquals("barbell-row", other.picture)
        assertNull(set(listOf(todo("a", done = true), todo("c", 1, done = true), todo("b"))).picture)
    }

    @Test
    fun notOnCardioNorWhileATimeRuns() {
        assertNull(set(listOf(todo("a")), listOf(press.copy(cardio = true))).picture)
        val plank = listOf(press.copy(timed = true))
        assertEquals("bench-press", set(listOf(todo("a")), plank).picture)
        assertNull(set(listOf(todo("a", startedMs = 0)), plank).picture)
    }

    @Test
    fun givenUpWhenNobodySeesItOrTheRestIsAlmostOver() {
        assertFalse(picturePast(first, unseen = false))
        assertTrue(picturePast(first, unseen = true))
        val sets = listOf(todo("a"))
        assertFalse(picturePast(set(sets, restLeftS = PICTURE_LEAST_REST_S + 1), unseen = false))
        assertTrue(picturePast(set(sets, restLeftS = PICTURE_LEAST_REST_S), unseen = false))
        assertTrue(showsPicture(first, pastSetId = null))
        assertFalse(showsPicture(first, pastSetId = "a"))
    }

    @Test
    fun aRestThatRunsOutDoesNotTakeAwayAPictureThatIsUp() {
        val memory = PictureMemory()
        assertTrue(memory.shows(set(listOf(todo("a")), restLeftS = 7), unseen = false))
        assertTrue(memory.shows(set(listOf(todo("a")), restLeftS = 5), unseen = false))
    }

    @Test
    fun whatCameDueUnseenIsNotShownLater() {
        val memory = PictureMemory()
        assertFalse(memory.shows(first, unseen = true))
        assertFalse(memory.shows(first, unseen = false))
    }

    @Test
    fun theWristDownOrTheListWhileItIsUpEndsIt() {
        val memory = PictureMemory()
        assertTrue(memory.shows(first, unseen = false))
        assertFalse(memory.shows(first, unseen = true))
        assertFalse(memory.shows(first, unseen = false))
    }

    @Test
    fun onceGoneItDoesNotComeBack() {
        val tapped = PictureMemory()
        assertTrue(tapped.shows(first, unseen = false))
        tapped.gone("a")
        assertFalse(tapped.shows(first, unseen = false))

        // Confirmed while up and undone at once.
        val confirmed = PictureMemory()
        assertTrue(confirmed.shows(first, unseen = false))
        assertFalse(confirmed.shows(set(listOf(todo("a", done = true), todo("b"))), unseen = false))
        assertFalse(confirmed.shows(first, unseen = false))

        // A timed set started while up, then cancelled.
        val plank = listOf(press.copy(timed = true))
        val started = PictureMemory()
        assertTrue(started.shows(set(listOf(todo("a")), plank), unseen = false))
        assertFalse(started.shows(set(listOf(todo("a", startedMs = 0)), plank), unseen = false))
        assertFalse(started.shows(set(listOf(todo("a")), plank), unseen = false))
    }

    @Test
    fun theNextNewExerciseHasItsOwn() {
        val memory = PictureMemory()
        assertTrue(memory.shows(first, unseen = false))
        assertTrue(memory.shows(other, unseen = false))
    }
}
