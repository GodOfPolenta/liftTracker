// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** `docs/garmin.md`, `w.x` and `w.s` of a cardio exercise. */
class GarminCardioAnswerTest {
    private val snapshot =
        """{"schema":"lifttracker.watch/1","workout":{"id":"w","name":"Run","exercises":[""" +
            """{"name":"Run","weighted":false,"count":false,"cardio":true,"distance_label":"mi",""" +
            """"distance_unit_m":1609.344},{"name":"Press","load_label":"kg","reps_label":"reps"}],""" +
            """"sets":[{"id":"a","ex":0,"label":"1/1","goal_s":1800,"goal_m":3000,"distance_m":1234.5},""" +
            """{"id":"b","ex":0,"label":"1/1"},{"id":"c","ex":1,"label":"1/1"}]}}"""

    private fun rows(key: String) =
        Json
            .parseToJsonElement(GarminAnswer.body(snapshot, "watch", 0))
            .jsonObject
            .getValue("w")
            .jsonObject
            .getValue(key)
            .jsonArray
            .map { it.toString() }

    @Test
    fun `only the rows of cardio are longer`() {
        assertEquals(
            listOf("""["Run",10,"","",-1,"","mi",1609]""", """["Press",1,"kg","reps",-1,""]"""),
            rows("x"),
        )
        assertEquals(
            listOf(
                """["a",0,"1/1","normal","",-1,-1,0,0,0,1800,-1,3000,1235]""",
                """["b",0,"1/1","normal","",-1,-1,0,0,0,-1,-1,-1,-1]""",
                """["c",1,"1/1","normal","",-1,-1,0,0,0,-1,-1]""",
            ),
            rows("s"),
        )
    }
}
