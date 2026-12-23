// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import io.github.lifttracker.core.reps.SetToCount
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class WatchSnapshotTest {
    @Test
    fun `reads a snapshot and ignores unknown keys`() {
        val snapshot =
            WatchSnapshot.parse(
                """{"schema":"lifttracker.watch/1","later":1,"acks":{"4f1c2a9be07d":12},"workout":{
                "id":"w","name":"Push","rest_end_ms":1797955200000,"loads":[[2,4.5]],
                "exercises":[{"name":"Press","weighted":true,"load_label":"kg","reps_label":"reps","loads":0}],
                "sets":[{"id":"s","ex":0,"label":"1/1","type":"normal","target":"8–10","load":20,"reps":10,
                "rest_s":120,"done":false,"x":[]}]}}""",
            )!!
        assertEquals(mapOf("4f1c2a9be07d" to 12L), snapshot.acks)
        val workout = snapshot.workout!!
        assertEquals(1797955200000L, workout.restEndMs)
        assertEquals(listOf(listOf(2.0, 4.5)), workout.loads)
        assertEquals(SnapshotSet("s", 0, "1/1", "normal", "8–10", 20.0, 10, 120, false), workout.sets.single())
    }

    @Test
    fun `count and each side are false when absent`() {
        val snapshot =
            WatchSnapshot.parse(
                """{"schema":"lifttracker.watch/1","workout":{"id":"w","sets":[],
                "exercises":[{"name":"Curl","count":true,"each_side":true},{"name":"Plank"}]}}""",
            )!!
        val (curl, plank) = snapshot.workout!!.exercises
        assertEquals(listOf(true, true), listOf(curl.count, curl.eachSide))
        assertEquals(listOf(false, false), listOf(plank.count, plank.eachSide))
    }

    @Test
    fun `reps follow is read and false when absent`() {
        val snapshot =
            WatchSnapshot.parse(
                """{"schema":"lifttracker.watch/1","workout":{"id":"w","exercises":[{"name":"Press"}],
                "sets":[{"id":"a","ex":0,"reps_follow":true},{"id":"b","ex":0}]}}""",
            )!!
        assertEquals(listOf(true, false), snapshot.workout!!.sets.map { it.repsFollow })
    }

    @Test
    fun `no workout in progress`() {
        val snapshot = WatchSnapshot.parse("""{"schema":"lifttracker.watch/1","acks":{},"workout":null}""")
        assertNotNull(snapshot)
        assertNull(snapshot!!.workout)
    }

    @Test
    fun `malformed or of another major version`() {
        val set = """{"id":"s","ex":1}"""
        listOf(
            "",
            "[]",
            "{}",
            """{"schema":"lifttracker.watch/2","workout":null}""",
            """{"schema":"lifttracker.watch/1"}""",
            """{"schema":"lifttracker.watch/1","workout":{"id":"w"}}""",
            """{"schema":"lifttracker.watch/1","workout":{"id":"w","exercises":[],"sets":[$set]}}""",
            """{"schema":"lifttracker.watch/1","acks":{"a":"x"},"workout":null}""",
        ).forEach { assertNull(WatchSnapshot.parse(it), it) }
    }

    @Test
    fun `events message and back`() {
        val queue = EventQueue().done("w", "s", 22.0, 9, 5).done("w", "t", null, null, 6).undo("w", "s", 7)
        val json = queue.message("4f1c2a9be07d")
        assertEquals(queue.events, EventQueue.parseEvents(json))
        assertEquals(
            """{"schema":"lifttracker.watch-events/1","watch":"a","events":[""" +
                """{"seq":1,"workout":"w","set":"s","type":"done","load":22,"reps":9,"at_ms":5}]}""",
            EventQueue().done("w", "s", 22.0, 9, 5).message("a"),
        )
    }

    @Test
    fun `counted reps and their start are sent only when there are`() {
        val queue = EventQueue().done("w", "a", 20.0, 10, 9_000, 9, 4_000).done("w", "b", 20.0, 10, 12_000)
        val message = queue.message("a")
        assertTrue(""""counted":9,"started_ms":4000,"at_ms":9000""" in message)
        assertTrue(""""reps":10,"at_ms":12000""" in message)
        assertEquals(queue.events, EventQueue.parseEvents(message))
    }

    @Test
    fun `a queue stored without counts is still read`() {
        val stored =
            """{"events":[{"seq":1,"workout":"w","set":"a","type":"done","load":20,"reps":10,"at_ms":5}]}"""
        val event = EventQueue.parseEvents(stored).single()
        assertNull(event.counted)
        assertNull(event.startedMs)
    }

    @Test
    fun `only a set to do of a counted exercise is counted`() {
        val curl = SnapshotExercise("Curl", true, "kg", "reps", null, count = true, eachSide = true)
        val plank = SnapshotExercise("Plank", false, "", "reps", null)
        val sets =
            listOf(
                SnapshotSet("a", 0, "1", "normal", null, 20.0, 10, 90, false),
                SnapshotSet("b", 1, "2", "normal", null, null, 10, 90, false),
            )
        val snapshot =
            WatchSnapshot(emptyMap(), SnapshotWorkout("w", "Push", null, emptyList(), listOf(curl, plank), sets))

        fun counted(queue: EventQueue) = WatchWorkout.setToCount(WatchWorkout.view(snapshot, queue, "me"))

        assertEquals(SetToCount("a", 10, true, "Curl"), counted(EventQueue()))
        assertNull(counted(EventQueue().done("w", "a", 20.0, 10, 0)))
        assertNull(WatchWorkout.setToCount(null))
    }
}
