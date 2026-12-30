// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.watch

import io.github.lifttracker.core.watch.WatchProtocol
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchRulesTest {
    @Test
    fun thePauseDoublesUpToHalfAMinute() {
        val backoff = Backoff()
        assertEquals(listOf(2_000L, 4_000L, 8_000L, 16_000L, 30_000L, 30_000L), List(6) { backoff.next() })
        backoff.reset()
        assertEquals(2_000L, backoff.next())
    }

    @Test
    fun theFirstWatchIsTakenThenOnlyThatOne() {
        val id = watchId(byteArrayOf(0x4f, 0x1c, 0x2a, 0x9b.toByte(), 0xe0.toByte(), 0x7d))
        assertEquals("4f1c2a9be07d", id)
        assertNull(watchId(null))
        assertNull(watchId(byteArrayOf(1, 2)))
        assertTrue(isWanted(null, id))
        assertTrue(isWanted(id, id))
        assertFalse(isWanted("000000000000", id))
        assertFalse(isWanted(null, null))
    }

    @Test
    fun whetherAWorkoutIsRunning() {
        assertEquals(true, workoutRunning("""{"workout":{"id":"w"}}"""))
        assertEquals(false, workoutRunning("""{"workout":null}"""))
        assertNull(workoutRunning("{}"))
        assertNull(workoutRunning("[1]"))
        assertNull(workoutRunning("not json"))
    }

    @Test
    fun theIdOfTheWorkout() {
        assertEquals("w", workoutId("""{"workout":{"id":"w"}}"""))
        assertNull(workoutId("""{"workout":null}"""))
        assertNull(workoutId("""{"workout":{"id":null}}"""))
        assertNull(workoutId("not json"))
    }

    @Test
    fun snapshotsOverTheLimitAreRefused() {
        assertTrue(fitsWatch("a".repeat(WatchProtocol.MAX_MESSAGE_BYTES)))
        assertFalse(fitsWatch("a".repeat(WatchProtocol.MAX_MESSAGE_BYTES + 1)))
        assertFalse(fitsWatch("è".repeat(WatchProtocol.MAX_MESSAGE_BYTES / 2 + 1)))
    }

    @Test
    fun theMessageIsEscapedAsAStringLiteral() {
        val script = eventsScript("{\"a\":\"');\u2028\u2029\\\n\"}")
        assertEquals(
            "window.LiftTrackerWatch && window.LiftTrackerWatch.receive(" +
                "\"{\\\"a\\\":\\\"');\\u2028\\u2029\\\\\\n\\\"}\")",
            script,
        )
    }

    @Test
    fun aWorkoutStartedOnTheWatchIsNotOpenedOnIt() {
        assertEquals("w", workoutToOpen("""{"workout":{"id":"w"}}"""))
        assertEquals("w", workoutToOpen("""{"workout":{"id":"w","begun_on":null}}"""))
        assertNull(workoutToOpen("""{"workout":{"id":"w","begun_on":"4f1c2a9be07d"}}"""))
        assertNull(workoutToOpen("""{"workout":null}"""))
        assertNull(workoutToOpen("not json"))
    }

    @Test
    fun onlyRoutinesAreTakenAsRoutines() {
        val schema = "lifttracker.watch-routines/1"
        assertEquals(2, routineCount("""{"schema":"$schema","routines":[{},{}]}"""))
        assertEquals(0, routineCount("""{"schema":"$schema","routines":[]}"""))
        assertNull(routineCount("""{"schema":"lifttracker.watch/1","routines":[]}"""))
        assertNull(routineCount("""{"schema":"$schema"}"""))
        assertNull(routineCount("not json"))
    }
}
