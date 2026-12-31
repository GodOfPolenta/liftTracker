// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.util.zip.CRC32

class GarminRoutinesTest {
    private fun routine(
        id: String,
        name: String,
        sets: String = "",
    ) = """{"about":"a – b","workout":{"id":"$id","name":"$name","rest_end_ms":null,"loads":[],""" +
        """"exercises":[{"name":"E","weighted":false,"load_label":"kg","reps_label":"reps"}],"sets":[$sets]}}"""

    private fun set(id: String) = """{"id":"$id","ex":0,"label":"1/1","type":"normal","rest_s":0,"done":false}"""

    private fun message(
        vararg routines: String,
        days: String = "{}",
    ) = """{"schema":"lifttracker.watch-routines/1","made_ms":5,"routines":[${routines.joinToString(",")}],""" +
        """"days":$days}"""

    private fun names(routines: GarminRoutines) = routines.routines.values.map { it["n"].toString().take(2) }

    /** A routine whose text has exactly [bytes] bytes, the name in two-byte characters. */
    private fun sized(
        id: String,
        bytes: Int,
    ): String {
        val rest = bytes - """{"n":"$id","l":[],"x":[["E",0,"kg","reps",-1,""]],"s":[]}""".length
        return routine(id, id + "é".repeat(rest / 2) + "x".repeat(rest % 2))
    }

    @Test
    fun `a routine too long is left out, with its places in the days`() {
        val days = """{"2026-12-31":[[2,"c"],[0,"a"]],"2026-12-30":[[0,"Now – here"],[1,"b"]]}"""
        val routines =
            GarminRoutines.parse(
                message(sized("p0", 12_000), sized("p1", 12_001), sized("p2", 100), days = days),
            )!!

        assertEquals(listOf("\"p", "\"p"), names(routines))
        assertEquals(
            """[["2026-12-30",[[0,"Now - here"]]],["2026-12-31",[[1,"c"],[0,"a"]]]]""",
            routines.list["d"].toString(),
        )
    }

    @Test
    fun `no more than 48,000 bytes in all`() {
        val message =
            message(
                sized("p0", 12_000),
                sized("p1", 12_000),
                sized("p2", 12_000),
                sized("p3", 11_900),
                sized("p4", 101),
                sized("p5", 100),
            )
        val routines = GarminRoutines.parse(message)!!

        assertEquals(48_000, routines.routines.values.sumOf { it.toString().encodeToByteArray().size })
        assertEquals(5, routines.routines.size)
    }

    @Test
    fun `sets are numbered and keep what stands after the colon`() {
        val sets = listOf("u:right", "u:left", "v", "w:a:b").joinToString(",", transform = ::set)
        val routines = GarminRoutines.parse(message(routine("p", "P", sets)))!!
        val (number, plan) = routines.routines.entries.single()

        val ids = Regex("""\["([^"]*)",0,"1/1"""").findAll(plan.toString()).map { it.groupValues[1] }.toList()
        assertEquals(listOf("0:right", "0:left", "1", "2:a:b"), ids)
        val crc = CRC32().apply { update(plan.toString().encodeToByteArray()) }
        assertEquals(crc.value and 0x7fffffff, number)
        assertEquals("""[["p",$number,"P","a - b"]]""", routines.list["i"].toString())
    }

    @Test
    fun `no routines is an empty list, and nonsense none`() {
        assertEquals("""{"m":"5","i":[],"d":[]}""", GarminRoutines.parse(message())!!.list.toString())
        assertNull(GarminRoutines.parse("nonsense"))
        assertNull(GarminRoutines.parse(message(routine("", "n"))))
    }
}
