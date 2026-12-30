// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.util.zip.CRC32

class GarminAnswerTest {
    private val watch = "4f1c2a9be07d"

    private val snapshot =
        """{"schema":"lifttracker.watch/1","acks":{"$watch":12},"heart_acks":{"$watch":1797955070},"workout":{
        |"id":"w1","name":"Push – A","rest_end_ms":1797955200499,"loads":[[2,4.5,6]],
        |"exercises":[
        |{"name":"Bench — flat","weighted":true,"load_label":"kg","reps_label":"reps","loads":0,"speed":true},
        |{"name":"Plank","weighted":false,"count":false,"timed":true,"load_label":"kg","reps_label":"reps",
        |"loads":null,"group":"Superset 1/2"}],
        |"sets":[
        |{"id":"s1","ex":0,"label":"2/4","type":"normal","target":"8–10","load":22.5,"reps":10,"rest_s":120,
        |"done":false,"reps_follow":true,"recording":true},
        |{"id":"s2","ex":1,"label":"1/1","type":"normal","target":null,"load":null,"reps":null,"rest_s":0,
        |"done":true,"goal_s":60,"started_ms":1797955201500}]}}
        """.trimMargin()

    private val rest =
        """"a":12,"h":1797955070,"w":{"i":"w1","n":"Push - A","r":1797955200,"l":[[2000,4500,6000]],""" +
            """"x":[["Bench - flat",1,"kg","reps",0,""],["Plank",6,"kg","reps",-1,"Superset 1/2"]],""" +
            """"s":[["s1",0,"2/4","normal","8-10",22500,10,120,0,3,-1,-1],""" +
            """["s2",1,"1/1","normal","",-1,-1,0,1,0,60,1797955202]]}"""

    private fun crc(text: String) = CRC32().apply { update(text.encodeToByteArray()) }.value and 0x7fffffff

    @Test
    fun `the whole answer in compact form`() {
        assertEquals("""{"v":${crc("{$rest}")},$rest}""", GarminAnswer.body(snapshot, watch, 0))
    }

    @Test
    fun `only v when the watch has it already`() {
        val v = crc("{$rest}")
        assertEquals("""{"v":$v}""", GarminAnswer.body(snapshot, watch, v))
    }

    @Test
    fun `the start and the offer to finish stand last`() {
        val started =
            snapshot.replace(""""id":"w1",""", """"id":"w1","started_ms":1797950000400,"can_end":true,""")
        val answer = GarminAnswer.body(started, watch, 0)
        assertTrue(answer.endsWith(""",1797955202]],"b":1797950000,"e":1}}"""), answer)
    }

    @Test
    fun `a broken snapshot is no workout`() {
        val rest = """"a":0,"h":0"""
        val expected = """{"v":${crc("{$rest}")},$rest}"""
        assertEquals(expected, GarminAnswer.body("nonsense", watch, 0))
    }

    @Test
    fun `without a workout the acks are still those of the snapshot`() {
        val none = """{"schema":"lifttracker.watch/1","acks":{"$watch":3},"workout":null}"""
        val answer = GarminAnswer.body(none, watch, 0)
        assertTrue(answer.endsWith(""""a":3,"h":0}"""), answer)
        assertTrue(GarminAnswer.body(none, "other", 0).endsWith(""""a":0,"h":0}"""))
    }
}
