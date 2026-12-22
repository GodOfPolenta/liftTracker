// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class WatchOptionsTest {
    @Test
    fun `load options`() {
        assertEquals(listOf(2.0, 3.0, 4.0), WatchWorkout.loadOptions(listOf(2.0, 4.0), 3.0))
        assertEquals(listOf(null, 2.0, 4.0), WatchWorkout.loadOptions(listOf(2.0, 4.0), null))
        val fallback = WatchWorkout.loadOptions(null, 20.0)
        assertEquals(listOf(0.0, 2.5, 5.0), fallback.take(3))
        assertEquals(100.0, fallback.last())
        assertEquals(160.0, WatchWorkout.loadOptions(emptyList(), 80.0).last())
        assertNull(WatchWorkout.loadOptions(null, null).first())
    }

    @Test
    fun `reps options`() {
        assertEquals((0..100).toList(), WatchWorkout.repsOptions(10))
        assertEquals(listOf(null, 0), WatchWorkout.repsOptions(null).take(2))
        assertEquals(120, WatchWorkout.repsOptions(120).last())
    }

    @Test
    fun `when the service stops`() {
        val idle = WatchLifetime.IDLE_LIMIT_MS
        val old = WatchLifetime.ABANDONED_LIMIT_MS
        assertFalse(WatchLifetime.shouldStop(idle - 1, false, false, false, 0, 0))
        assertTrue(WatchLifetime.shouldStop(idle, false, false, true, 0, 0))
        assertFalse(WatchLifetime.shouldStop(idle, false, true, false, 0, 0))
        assertFalse(WatchLifetime.shouldStop(old, true, false, true, 0, 0))
        assertFalse(WatchLifetime.shouldStop(old - 1, true, false, false, 0, 0))
        assertTrue(WatchLifetime.shouldStop(old, true, true, false, 0, 0))
    }
}
