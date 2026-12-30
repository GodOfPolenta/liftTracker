// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import io.github.lifttracker.core.id.UuidV7
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.util.Random

private const val ME = "me"

@Suppress("TooManyFunctions")
class OwnWorkoutTest {
    private val routine = WatchRoutines.parse(routinesJson())!!.find("a")!!
    private var next = 0

    private fun copy(atMs: Long = 1_000) = OwnWorkout.copy(routine, ME, atMs) { "id${next++}" }

    private fun begin(
        queue: EventQueue,
        begun: BegunWorkout,
        atMs: Long = 1_000,
    ) = queue.begin(begun.workout.id, "a", begun.setIds, atMs)

    private fun snapshot(
        workout: String?,
        ack: Long = 0,
    ) = WatchSnapshot(
        mapOf(ME to ack),
        workout?.let { routine.workout.copy(id = it, canEnd = false) },
    )

    @Test
    fun `a copy has new ids and is ready to show`() {
        val begun = copy(5_000)
        assertEquals("id0", begun.workout.id)
        assertEquals(listOf("id1", "id2"), begun.setIds)
        assertEquals(begun.setIds, begun.workout.sets.map { it.id })
        assertEquals(5_000L, begun.workout.startedMs)
        assertTrue(begun.workout.canEnd)
        assertTrue(begun.workout.restBeep)
        assertEquals(ME, begun.workout.begunOn)
        assertNull(begun.workout.restEndMs)
        assertEquals(begun.workout, WatchSnapshot.parse(begun.snapshot)?.workout)
    }

    @Test
    fun `entries of the same set keep their part after the colon`() {
        val json =
            routinesJson()
                .replace("\"${routine.workout.sets[0].id}\"", "\"s:right\"")
                .replace("\"${routine.workout.sets[1].id}\"", "\"s:left\"")
        val sided = WatchRoutines.parse(json)!!.find("a")!!
        val begun = OwnWorkout.copy(sided, ME, 1_000) { "id${next++}" }
        assertEquals(listOf("id1:right", "id1:left"), begun.setIds)
    }

    @Test
    fun `a whole workout offline`() {
        val begun = copy()
        val id = begun.workout.id
        var queue = begin(EventQueue(), begun)
        var view = WatchShown.view(null, begun.workout, queue, ME)!!
        assertTrue(view.own)
        assertTrue(view.canFinish)
        assertEquals(0, view.doneSets)
        assertEquals(0, view.current)
        queue = queue.done(id, "id1", 22.0, 8, 2_000)
        view = WatchShown.view(null, begun.workout, queue, ME)!!
        assertEquals(1, view.doneSets)
        assertEquals(92_000L, view.restEndMs)
        assertEquals(22.0, view.workout.sets[1].load)
        queue = queue.end(id, 3_000)
        assertNull(WatchShown.view(null, begun.workout, queue, ME))
    }

    @Test
    fun `the copy is dropped when the begin is acknowledged, also in the middle`() {
        val begun = copy()
        val queue = begin(EventQueue(), begun).done(begun.workout.id, "id1", 22.0, 8, 2_000)
        val acked = snapshot(begun.workout.id, ack = 1)
        assertTrue(WatchShown.ownPending(begun.workout, snapshot(null), queue, ME))
        assertFalse(WatchShown.ownPending(begun.workout, acked, queue, ME))
        assertFalse(WatchShown.ownPending(begun.workout, acked, queue.acknowledge(1), ME))
        val view = WatchShown.view(acked, begun.workout, queue.acknowledge(1), ME)!!
        assertFalse(view.own)
        assertFalse(view.canFinish)
        // The snapshot alone counts, also without a workout or with another one.
        assertNull(WatchShown.view(snapshot(null, ack = 1), begun.workout, queue.acknowledge(1), ME))
        assertEquals("w1", WatchShown.view(snapshot("w1", ack = 1), begun.workout, queue, ME)?.workout?.id)
    }

    @Test
    fun `the own workout comes before that of the phone until acknowledged, also once ended`() {
        val begun = copy()
        val queue = begin(EventQueue(), begun)
        assertEquals(begun.workout.id, WatchShown.view(snapshot("w1"), begun.workout, queue, ME)?.workout?.id)
        assertNull(WatchShown.view(snapshot("w1"), begun.workout, queue.end(begun.workout.id, 2_000), ME))
    }

    @Test
    fun `two workouts one after the other offline`() {
        val first = copy()
        val queue = begin(EventQueue(), first).end(first.workout.id, 2_000)
        val second = copy(3_000)
        val both = begin(queue, second, 3_000)
        assertEquals(second.workout.id, WatchShown.view(null, second.workout, both, ME)?.workout?.id)
        assertNotEquals(first.workout.id, second.workout.id)
        assertTrue(first.setIds.intersect(second.setIds.toSet()).isEmpty())
        // The first acknowledged, not yet the second: still its own copy.
        assertTrue(WatchShown.ownPending(second.workout, snapshot(null, ack = 2), both, ME))
    }

    @Test
    fun `an end hides the workout of a snapshot`() {
        val queue = EventQueue().end("w1", 2_000)
        assertNull(WatchShown.view(snapshot("w1"), null, queue, ME))
        assertEquals("w2", WatchShown.view(snapshot("w2"), null, queue, ME)?.workout?.id)
    }

    @Test
    fun `what was stored brings the workout back after a restart`() {
        val begun = copy()
        val queue = begin(EventQueue(), begun).done(begun.workout.id, "id1", 22.0, 8, 2_000)
        val own = WatchSnapshot.parse(begun.snapshot)!!.workout!!
        val restored = EventQueue(queue.nextSeq, EventQueue.parseEvents(queue.message(ME)))
        assertEquals(queue, restored)
        assertEquals(
            WatchShown.view(null, begun.workout, queue, ME),
            WatchShown.view(null, own, restored, ME),
        )
        // Killed after the copy was stored and before the begin was: nothing is shown.
        assertNull(WatchShown.view(null, own, EventQueue(), ME))
    }

    @Test
    fun `begin and end are written as the contract says and read back`() {
        val queue = EventQueue().begin("w", "a", listOf("s1", "s2"), 5).end("w", 9)
        assertEquals(
            """{"schema":"lifttracker.watch-events/1","watch":"me","routines":7,"events":[""" +
                """{"seq":1,"workout":"w","type":"begin","from":"a","sets":["s1","s2"],"at_ms":5},""" +
                """{"seq":2,"workout":"w","type":"end","at_ms":9}]}""",
            queue.message(ME, 7),
        )
        assertEquals(queue.events, EventQueue.parseEvents(queue.message(ME)))
    }

    @Test
    fun `a queue stored by an earlier version is read`() {
        val stored =
            """{"schema":"lifttracker.watch-events/1","watch":"me","events":[""" +
                """{"seq":3,"workout":"w","set":"s","type":"done","load":20,"reps":8,"at_ms":5},""" +
                """{"seq":4,"workout":"w","set":"s","type":"undo","at_ms":6}]}"""
        assertEquals(EventQueue(3).done("w", "s", 20.0, 8, 5).undo("w", "s", 6).events, EventQueue.parseEvents(stored))
    }

    @Test
    fun `ids are version 7 with the time first, in lower case`() {
        val random = Random(1)
        val first = UuidV7.generate(1_797_955_000_000, random)
        assertTrue(Regex("[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}").matches(first))
        assertEquals(1_797_955_000_000, UuidV7.timestampOf(first))
        assertEquals(first, UuidV7.generate(1_797_955_000_000, Random(1)))
        assertNotEquals(first, UuidV7.generate(1_797_955_000_000, random))
        assertNotEquals(copy().workout.id, OwnWorkout.copy(routine, ME, 1).workout.id)
    }

    @Test
    fun `a workout begun here does not open the screen again`() {
        assertFalse(WatchOpening.shouldOpen(true, "w", null, false, begunOn = ME, watch = ME))
        assertTrue(WatchOpening.shouldOpen(true, "w", null, false, begunOn = "other", watch = ME))
        assertTrue(WatchOpening.shouldOpen(true, "w", null, false, watch = ME))
    }
}
