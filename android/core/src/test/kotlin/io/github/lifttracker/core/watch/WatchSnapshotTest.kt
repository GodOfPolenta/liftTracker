// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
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
}
