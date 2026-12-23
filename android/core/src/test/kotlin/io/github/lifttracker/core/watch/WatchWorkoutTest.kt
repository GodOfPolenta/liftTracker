// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class WatchWorkoutTest {
    private fun set(
        id: String,
        ex: Int = 0,
        type: String = "normal",
        load: Double? = 20.0,
        reps: Int? = 10,
        restS: Int = 120,
        done: Boolean = false,
    ) = SnapshotSet(id, ex, id, type, null, load, reps, restS, done)

    private fun snapshot(
        vararg sets: SnapshotSet,
        acks: Map<String, Long> = emptyMap(),
    ): WatchSnapshot {
        val exercise = SnapshotExercise("Press", true, "kg", "reps", null)
        return WatchSnapshot(
            acks,
            SnapshotWorkout("w", "Push", null, emptyList(), listOf(exercise, exercise), sets.toList()),
        )
    }

    private fun view(
        snapshot: WatchSnapshot,
        queue: EventQueue,
    ) = WatchWorkout.view(snapshot, queue, ME)!!

    @Test
    fun `offline events apply over an older snapshot`() {
        val queue = EventQueue().done("w", "a", 20.0, 10, 1_000).done("w", "b", 20.0, 8, 200_000)
        val view = view(snapshot(set("a"), set("b"), set("c")), queue)
        assertEquals(listOf(true, true, false), view.workout.sets.map { it.done })
        assertEquals(2, view.current)
        assertEquals(320_000L, view.restEndMs)
        assertEquals("b", view.lastDone)
    }

    @Test
    fun `done, undo and done again`() {
        val start = snapshot(set("a"), set("b"))
        val done = EventQueue().done("w", "a", 22.0, 9, 1_000)
        val undone = done.undo("w", "a", 2_000)
        assertNull(view(start, undone).restEndMs)
        assertEquals(0, view(start, undone).current)
        assertEquals(22.0, view(start, undone).workout.sets[0].load)
        val again = view(start, undone.done("w", "a", 24.0, 8, 3_000))
        assertEquals(24.0, again.workout.sets[0].load)
        assertEquals(123_000L, again.restEndMs)
        assertTrue(again.workout.sets[0].done)
    }

    @Test
    fun `the first confirmation wins`() {
        val view = view(snapshot(set("a", done = true), set("b")), EventQueue().done("w", "a", 50.0, 1, 1_000))
        assertEquals(20.0, view.workout.sets[0].load)
        assertNull(view.restEndMs)
    }

    @Test
    fun `a changed load is carried to later sets that had the same, reps stay on their set`() {
        val start =
            snapshot(
                set("warm", type = "warmup"),
                set("a"),
                set("other", ex = 1),
                set("b", reps = 6),
                set("c", load = 30.0),
                set("d"),
            )
        val sets = view(start, EventQueue().done("w", "a", 22.0, 9, 0)).workout.sets
        assertEquals(listOf(20.0, 22.0, 20.0, 22.0, 30.0, 22.0), sets.map { it.load })
        assertEquals(listOf(10, 9, 10, 6, 10, 10), sets.map { it.reps })
    }

    @Test
    fun `the first reps fill later sets that have none`() {
        val start = snapshot(set("a", reps = null), set("b", reps = null), set("c", reps = 6))
        val sets = view(start, EventQueue().done("w", "a", 20.0, 9, 0)).workout.sets
        assertEquals(listOf(9, 9, 6), sets.map { it.reps })
    }

    @Test
    fun `a superset without rest ends the running one`() {
        val start = snapshot(set("a", restS = 90), set("b", ex = 1, restS = 0))
        val queue = EventQueue().done("w", "a", 20.0, 10, 0)
        assertEquals(90_000L, view(start, queue).restEndMs)
        assertNull(view(start, queue.done("w", "b", 20.0, 10, 1_000)).restEndMs)
    }

    @Test
    fun `an acknowledgement drops part of the queue`() {
        val queue = EventQueue().done("w", "a", 20.0, 10, 0).done("w", "b", 20.0, 10, 1)
        val start = snapshot(set("a"), set("b"), acks = mapOf(ME to 1L))
        // Acknowledged events are not applied even before they are dropped.
        assertFalse(view(start, queue).workout.sets[0].done)
        val left = queue.acknowledge(start.acks[ME])
        assertEquals(listOf(2L), left.events.map { it.seq })
        assertEquals(3L, left.nextSeq)
        assertEquals(queue, queue.acknowledge(null))
        assertEquals(10L, EventQueue().acknowledge(9).nextSeq)
    }

    @Test
    fun `events of another workout are not shown`() {
        val view = view(snapshot(set("a")), EventQueue().done("old", "a", 20.0, 10, 0))
        assertFalse(view.workout.sets[0].done)
        assertNull(WatchWorkout.view(WatchSnapshot(emptyMap(), null), EventQueue(), ME))
    }

    private companion object {
        const val ME = "4f1c2a9be07d"
    }
}
