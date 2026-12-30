// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.WatchRoutines
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RoutineScreensTest {
    private fun routine(id: String) =
        """{"about":"6 exercises","workout":{"id":"$id","name":"Name $id","exercises":[],"sets":[]}}"""

    private val routines =
        WatchRoutines.parse(
            """{"schema":"lifttracker.watch-routines/1","made_ms":1,
            "routines":[${routine("a")},${routine("b")},${routine("c")}],
            "days":{"2026-12-30":[[1,"Today"],[0,"Saturday"],[2,"Friday"]]}}""",
        )

    private fun state(
        nav: RoutineNav = RoutineNav(),
        begun: Set<String> = emptySet(),
    ) = routineScreenState(routines, begun, "2026-12-30", nav)!!

    @Test
    fun theFirstScreenProposesTheNextAndTheListHasTheOthers() {
        assertEquals(RoutineFace("b", "Name b", "6 exercises", "Today"), state().face)
        assertEquals(listOf("a", "c"), state().others.map { it.id })
        assertEquals("a", state(begun = setOf("b")).face.id)
        assertEquals("b", state(begun = setOf("b")).others.last().id)
    }

    @Test
    fun aPickedRoutineHasTheFirstScreenAndBackReturnsStepByStep() {
        val picked = RoutineNav().openList().pick("c")
        assertEquals("c", state(picked).face.id)
        assertEquals("Friday", state(picked).face.line)
        assertEquals(false, picked.showsList)
        val list = picked.back()!!
        assertEquals(true, list.showsList)
        assertEquals(RoutineNav(), list.back())
        assertNull(RoutineNav().back())
    }

    @Test
    fun aPickedRoutineGoneWithANewListGoesBackToTheList() {
        val nav = RoutineNav().openList().pick("c")
        assertEquals(nav, nav.within(routines))
        assertEquals(RoutineNav(listOpen = true), nav.copy(picked = "z").within(routines))
    }

    @Test
    fun withoutRoutinesThereIsNoScreenForThem() {
        assertNull(routineScreenState(null, emptySet(), "2026-12-30", RoutineNav()))
    }
}
