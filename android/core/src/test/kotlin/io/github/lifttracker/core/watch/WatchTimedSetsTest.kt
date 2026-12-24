// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

private const val ME = "me"

/** "Timed sets" of `docs/watch-protocol.md`. */
class WatchTimedSetsTest {
    private val plank = SnapshotExercise("Plank", false, "", "", null, noReps = true, timed = true)

    private fun set(
        id: String,
        done: Boolean = false,
        startedMs: Long? = null,
    ) = SnapshotSet(id, 0, id, "normal", null, null, null, 60, done, goalS = 45, startedMs = startedMs)

    private fun view(
        queue: EventQueue,
        vararg sets: SnapshotSet,
        restEndMs: Long? = null,
    ): WatchView {
        val workout = SnapshotWorkout("w", "Core", restEndMs, emptyList(), listOf(plank), sets.toList())
        return WatchWorkout.view(WatchSnapshot(emptyMap(), workout), queue, ME)!!
    }

    @Test
    fun `the new fields are read and have defaults`() {
        val snapshot =
            WatchSnapshot.parse(
                """{"schema":"lifttracker.watch/1","workout":{"id":"w",
                "exercises":[{"name":"Plank","count":false,"timed":true},{"name":"Press"}],
                "sets":[{"id":"a","ex":0,"goal_s":45,"started_ms":1797955200000},
                {"id":"b","ex":0,"goal_s":null,"started_ms":null},{"id":"c","ex":1}]}}""",
            )!!
        val workout = snapshot.workout!!
        assertEquals(listOf(true, false), workout.exercises.map { it.timed })
        assertEquals(listOf(45, null, null), workout.sets.map { it.goalS })
        assertEquals(listOf(1_797_955_200_000L, null, null), workout.sets.map { it.startedMs })
    }

    @Test
    fun `start and duration are written and read back`() {
        val queue = EventQueue().start("w", "a", 6_000).done("w", "a", null, null, 40_000, durationS = 34)
        val message = queue.message(ME)
        assertTrue("""{"seq":1,"workout":"w","set":"a","type":"start","at_ms":6000}""" in message)
        assertTrue(""""reps":null,"duration_s":34,"at_ms":40000""" in message)
        assertEquals(queue.events, EventQueue.parseEvents(message))
        assertTrue("duration_s" !in EventQueue().done("w", "a", null, null, 1).message(ME))
    }

    @Test
    fun `a start runs the set and ends the rest, the first one wins`() {
        val queue = EventQueue().start("w", "b", 6_000).start("w", "b", 9_000)
        val view = view(queue, set("a", done = true), set("b"), restEndMs = 50_000)
        assertEquals(6_000L, view.workout.sets[1].startedMs)
        assertNull(view.restEndMs)
        assertEquals("b", WatchWorkout.running(view)?.id)

        val phone = view(queue, set("a", startedMs = 2_000), set("b"))
        assertEquals(listOf(2_000L, null), phone.workout.sets.map { it.startedMs })
    }

    @Test
    fun `only the set to do can be running`() {
        val view = view(EventQueue().start("w", "b", 6_000), set("a"), set("b"), restEndMs = 50_000)
        assertNull(view.workout.sets[1].startedMs)
        assertEquals(50_000L, view.restEndMs)
        assertNull(WatchWorkout.running(view))

        val stale = view(EventQueue(), set("a"), set("b", startedMs = 6_000))
        assertNull(stale.workout.sets[1].startedMs)

        val done = view(EventQueue().start("w", "a", 6_000), set("a", done = true))
        assertNull(done.workout.sets[0].startedMs)
    }

    @Test
    fun `a done stops the time and starts the rest`() {
        val queue = EventQueue().start("w", "a", 6_000).done("w", "a", null, null, 40_000, durationS = 34)
        val view = view(queue, set("a"), set("b"))
        assertEquals(listOf(true, false), view.workout.sets.map { it.done })
        assertNull(view.workout.sets[0].startedMs)
        assertEquals(100_000L, view.restEndMs)
    }

    @Test
    fun `an undo cancels a running time and leaves the set to do`() {
        val queue = EventQueue().start("w", "b", 6_000).undo("w", "b", 3_000)
        val view = view(queue, set("a", done = true), set("b"))
        assertNull(view.workout.sets[1].startedMs)
        assertEquals(1, view.current)
        assertTrue(view.workout.sets[0].done)

        // And one of a done set takes the time of the snapshot away too.
        val undone = view(EventQueue().undo("w", "a", 1), set("a", done = true, startedMs = 5_000))
        assertNull(undone.workout.sets[0].startedMs)
    }

    @Test
    fun `the seconds held are rounded and below one cancel`() {
        assertNull(WatchWorkout.heldSeconds(10_000, 5_000))
        assertNull(WatchWorkout.heldSeconds(10_000, 9_000))
        assertNull(WatchWorkout.heldSeconds(10_000, 10_999))
        assertEquals(1, WatchWorkout.heldSeconds(10_000, 11_000))
        assertEquals(30, WatchWorkout.heldSeconds(10_000, 40_999))
        assertEquals(31, WatchWorkout.heldSeconds(10_000, 41_000))
    }

    @Test
    fun `the next signal is the start then the goal`() {
        assertEquals(10_000L, WatchWorkout.nextSignalMs(10_000, 30, 5_000))
        assertEquals(40_000L, WatchWorkout.nextSignalMs(10_000, 30, 10_000))
        assertNull(WatchWorkout.nextSignalMs(10_000, 30, 40_000))
        assertNull(WatchWorkout.nextSignalMs(10_000, null, 10_000))
        assertNull(WatchWorkout.nextSignalMs(null, 30, 0))
        assertEquals(listOf(10_000L, 13_000L), WatchWorkout.signalTimes(10_000, 3))
        assertEquals(5_000L, WatchWorkout.TIMER_LEAD_MS)
    }
}
