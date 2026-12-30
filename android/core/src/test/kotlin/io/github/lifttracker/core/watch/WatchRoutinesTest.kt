// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

internal fun prepared(
    id: String,
    name: String = id,
): String =
    """{"about":"about $name","workout":{"id":"$id","name":"$name","loads":[[2,4]],"rest_beep":true,
    "exercises":[{"name":"Press","weighted":true,"load_label":"kg","reps_label":"reps","loads":0}],
    "sets":[{"id":"$id-1","ex":0,"label":"1/2","type":"normal","load":20,"reps":10,"rest_s":90,"done":false},
            {"id":"$id-2","ex":0,"label":"2/2","type":"normal","load":20,"reps":10,"rest_s":90,"done":false}]}}"""

internal fun routinesJson(
    madeMs: Long = 1_000,
    days: String = """{"2026-12-30":[[2,"Today"],[0,"Saturday"],[1,"Friday"]],"2027-01-05":[[1,"Next"],[0,"x"]]}""",
): String =
    """{"schema":"lifttracker.watch-routines/1","made_ms":$madeMs,
    "routines":[${prepared("a")},${prepared("b")},${prepared("c")}],"days":$days}"""

class WatchRoutinesTest {
    private val routines = WatchRoutines.parse(routinesJson())!!

    private fun order(
        date: String,
        begun: Set<String> = emptySet(),
        list: WatchRoutines = routines,
    ) = list.forDay(date, begun).map { it.routine.workout.id to it.line }

    @Test
    fun `the list is read`() {
        assertEquals(1_000L, routines.madeMs)
        assertEquals("about b", routines.find("b")?.about)
        assertEquals(
            2,
            routines
                .find("b")
                ?.workout
                ?.sets
                ?.size,
        )
        assertNull(routines.find("z"))
    }

    @Test
    fun `malformed or another schema is null`() {
        assertNull(WatchRoutines.parse("nope"))
        assertNull(WatchRoutines.parse(routinesJson().replace("routines/1", "routines/2")))
        assertNull(WatchRoutines.parse("""{"schema":"lifttracker.watch/1","workout":null}"""))
        assertNull(WatchRoutines.parse(routinesJson().replace("\"made_ms\":1000,", "")))
        assertNull(WatchRoutines.parse(routinesJson().replace("\"ex\":0", "\"ex\":9")))
        assertNull(WatchSnapshot.parse(routinesJson()))
    }

    @Test
    fun `a day of the list gives its order`() {
        assertEquals(listOf("c" to "Today", "a" to "Saturday", "b" to "Friday"), order("2026-12-30"))
    }

    @Test
    fun `before the first day it is the first, after the last the last without lines`() {
        assertEquals(order("2026-12-30"), order("2026-12-01"))
        assertEquals(listOf("b" to null, "a" to null, "c" to null), order("2027-02-01"))
    }

    @Test
    fun `missing and begun routines go to the end without a line`() {
        assertEquals(listOf("b" to "Next", "a" to "x", "c" to null), order("2027-01-05"))
        assertEquals(listOf("a" to "Saturday", "b" to "Friday", "c" to null), order("2026-12-30", setOf("c")))
    }

    @Test
    fun `indexes out of range are ignored and without days the order is that of the list`() {
        val odd = WatchRoutines.parse(routinesJson(days = """{"2026-12-30":[[7,"no"],[-1,"no"],[1,"yes"]]}"""))!!
        assertEquals(listOf("b" to "yes", "a" to null, "c" to null), order("2026-12-30", list = odd))
        val none = WatchRoutines.parse(routinesJson(days = "{}"))!!
        assertEquals(listOf("a" to null, "b" to null, "c" to null), order("2026-12-30", list = none))
    }

    @Test
    fun `only what was started after the list was made stays at the end`() {
        assertEquals(mapOf("b" to 2_000L), begunSince(mapOf("a" to 500L, "b" to 2_000L), 1_000))
    }
}
