// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** `reps_follow`: the confirmed reps of a range carry to the later sets. */
class WatchRepsFollowTest {
    private val plain = SnapshotSet("a", 0, "1", "normal", null, 20.0, 10, 120, false)
    private val range = plain.copy(repsFollow = true)

    private fun view(
        sets: List<SnapshotSet>,
        queue: EventQueue,
    ): List<SnapshotSet> {
        val exercise = SnapshotExercise("Press", true, "kg", "reps", null)
        val workout = SnapshotWorkout("w", "Push", null, emptyList(), listOf(exercise, exercise), sets)
        return WatchWorkout.view(WatchSnapshot(emptyMap(), workout), queue, "me")!!.workout.sets
    }

    @Test
    fun `later sets that had the same load and reps follow`() {
        val start =
            listOf(
                plain.copy(id = "warm", type = "warmup"),
                range,
                plain.copy(id = "other", ex = 1),
                plain.copy(id = "b"),
                plain.copy(id = "reps", reps = 6),
                plain.copy(id = "load", load = 30.0),
                plain.copy(id = "done", done = true),
                plain.copy(id = "c"),
            )
        val sets = view(start, EventQueue().done("w", "a", 22.0, 8, 0))
        assertEquals(listOf(10, 8, 10, 8, 6, 10, 10, 8), sets.map { it.reps })
        assertEquals(listOf(20.0, 22.0, 20.0, 22.0, 22.0, 30.0, 20.0, 22.0), sets.map { it.load })
    }

    @Test
    fun `without the flag on the confirmed set the reps do not follow`() {
        val sets = view(listOf(plain, range.copy(id = "b")), EventQueue().done("w", "a", 20.0, 8, 0))
        assertEquals(listOf(8, 10), sets.map { it.reps })
    }

    @Test
    fun `undo only unticks the set`() {
        val start = listOf(range, range.copy(id = "b"))
        val queue = EventQueue().done("w", "a", 20.0, 8, 0)
        val done = view(start, queue)
        assertEquals(listOf(done[0].copy(done = false), done[1]), view(start, queue.undo("w", "a", 1_000)))
    }
}
