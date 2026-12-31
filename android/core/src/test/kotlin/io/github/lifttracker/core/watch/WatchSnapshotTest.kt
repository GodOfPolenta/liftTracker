// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

@Suppress("TooManyFunctions")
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
    fun `speed is false when absent and count false means no reps`() {
        val snapshot =
            WatchSnapshot.parse(
                """{"schema":"lifttracker.watch/1","workout":{"id":"w","sets":[],
                "exercises":[{"name":"Squat","speed":true},{"name":"Plank","count":false}]}}""",
            )!!
        val (squat, plank) = snapshot.workout!!.exercises
        assertEquals(listOf(true, false), listOf(squat.speed, squat.noReps))
        assertEquals(listOf(false, true), listOf(plank.speed, plank.noReps))
    }

    @Test
    fun `the group is read and null when absent`() {
        val snapshot =
            WatchSnapshot.parse(
                """{"schema":"lifttracker.watch/1","workout":{"id":"w","sets":[],
                "exercises":[{"name":"Press","group":"Superset 1/2"},{"name":"Squat"}]}}""",
            )!!
        assertEquals(listOf("Superset 1/2", null), snapshot.workout!!.exercises.map { it.group })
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
    fun `the icon is a file name with at most one folder, else none`() {
        val names =
            listOf("back-squat", "woman/back-squat", "../secret", "a/b/c", "/a", "a/", "a.webp", "", "two words")
        val exercises = names.joinToString(",") { """{"name":"x","icon":"$it"}""" } + """,{"name":"x"}"""
        val snapshot =
            WatchSnapshot.parse(
                """{"schema":"lifttracker.watch/1","workout":{"id":"w","sets":[],"exercises":[$exercises]}}""",
            )!!
        assertEquals(
            listOf("back-squat", "woman/back-squat") + List(names.size - 1) { null },
            snapshot.workout!!.exercises.map { it.icon },
        )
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
    fun `pushes are sent rounded and only when there are`() {
        val measured = listOf(WatchPush(4_000, 0.9200000001, 0.38049), WatchPush(8_000, 1.0, 0.3726))
        val queue = EventQueue().done("w", "a", 20.0, 3, 9_000, measured).done("w", "b", 20.0, 10, 12_000)
        val message = queue.message("a")
        assertTrue(""""pushes":[[4000,0.92,0.38],[8000,1,0.373]],"at_ms":9000""" in message)
        assertTrue(""""reps":10,"at_ms":12000""" in message)
        val (first, second) = EventQueue.parseEvents(message)
        assertEquals(listOf(WatchPush(4_000, 0.92, 0.38), WatchPush(8_000, 1.0, 0.373)), first.pushes)
        assertEquals(queue.events[1], second)
    }

    @Test
    fun `a queue stored by the previous version is still read`() {
        val stored =
            """{"events":[{"seq":1,"workout":"w","set":"a","type":"done","load":20,"reps":10,""" +
                """"counted":9,"started_ms":4000,"at_ms":5}]}"""
        val event = EventQueue.parseEvents(stored).single()
        assertEquals(10, event.reps)
        assertTrue(event.pushes.isEmpty())
    }

    @Test
    fun `only a set to do of an exercise with speed is measured`() {
        val squat = SnapshotExercise("Squat", true, "kg", "reps", null, speed = true)
        val curl = SnapshotExercise("Curl", true, "kg", "reps", null)
        val sets =
            listOf(
                SnapshotSet("a", 0, "1", "normal", null, 20.0, 10, 90, false),
                SnapshotSet("b", 1, "2", "normal", null, null, 10, 90, false),
            )
        val snapshot =
            WatchSnapshot(emptyMap(), SnapshotWorkout("w", "Legs", null, emptyList(), listOf(squat, curl), sets))

        fun measured(queue: EventQueue) = WatchWorkout.setToMeasure(WatchWorkout.view(snapshot, queue, "me"))

        assertEquals(SetToMeasure("a", 10), measured(EventQueue()))
        assertNull(measured(EventQueue().done("w", "a", 20.0, 10, 0)))
        assertNull(WatchWorkout.setToMeasure(null))
    }
}
