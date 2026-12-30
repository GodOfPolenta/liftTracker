// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.watch

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchLinkTest {
    private val idle =
        LinkNeeds(
            enabled = true,
            service = false,
            sinceFrontMs = 0,
            workout = false,
            blocked = false,
            connected = false,
            connecting = false,
        )

    @Test
    fun theScreenSearchesForAMinuteWithoutAWorkout() {
        assertTrue(linkWanted(idle))
        assertTrue(linkWanted(idle.copy(sinceFrontMs = FRONT_SEARCH_MS - 1)))
        assertFalse(linkWanted(idle.copy(sinceFrontMs = FRONT_SEARCH_MS)))
        assertTrue(linkWanted(idle.copy(sinceFrontMs = FRONT_SEARCH_MS, connecting = true)))
        assertTrue(linkWanted(idle.copy(sinceFrontMs = 10 * FRONT_SEARCH_MS, connected = true)))
    }

    @Test
    fun aLinkWithoutAWorkoutNeedsTheScreenASnapshotAndBluetooth() {
        val connected = idle.copy(connected = true)
        assertFalse(linkWanted(connected.copy(sinceFrontMs = null)))
        assertFalse(linkWanted(connected.copy(workout = null)))
        assertFalse(linkWanted(connected.copy(workout = true)))
        assertFalse(linkWanted(connected.copy(blocked = true)))
        assertFalse(linkWanted(connected.copy(enabled = false)))
    }

    @Test
    fun theServiceKeepsTheLinkWithTheScreenOffToo() {
        val service = idle.copy(service = true, sinceFrontMs = null, workout = true)
        assertTrue(linkWanted(service))
        assertTrue(linkWanted(service.copy(workout = false)))
        assertFalse(linkWanted(service.copy(enabled = false)))
    }

    @Test
    fun theSnapshotIsWrittenFirstThenTheRoutinesWithoutAWorkout() {
        val none = Published(1, "none", running = false)
        val running = Published(3, "running", running = true)
        val routines = Routines(2, "routines")
        assertNull(nextWrite(null, routines, 0, 0))
        assertEquals(WatchWrite(1, "none", routines = false), nextWrite(none, routines, 0, 0))
        assertEquals(WatchWrite(2, "routines", routines = true), nextWrite(none, routines, 1, 0))
        assertNull(nextWrite(none, routines, 1, 2))
        assertNull(nextWrite(none, null, 1, 0))
        assertEquals(WatchWrite(3, "running", routines = false), nextWrite(running, routines, 1, 0))
        assertNull(nextWrite(running, routines, 3, 0))
    }
}
