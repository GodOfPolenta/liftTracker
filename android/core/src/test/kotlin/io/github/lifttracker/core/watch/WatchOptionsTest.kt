// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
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
}
