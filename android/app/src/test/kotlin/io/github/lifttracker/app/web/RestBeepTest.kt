// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import io.github.lifttracker.app.treadmill.MemoryKeyValues
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RestBeepTest {
    @Test
    fun `off until the page says yes, and the choice survives a restart`() {
        val values = MemoryKeyValues()
        val settings = RestBeepSettings(values)
        assertFalse(settings.on)
        settings.choose("yes")
        assertTrue(RestBeepSettings(values).on)
        listOf("no", "Yes", "", null).forEach {
            settings.choose("yes")
            settings.choose(it)
            assertFalse(RestBeepSettings(values).on)
        }
    }

    @Test
    fun `a stop covers the beeps asked for before it, not the later ones`() {
        val starts = BeepStarts()
        val first = starts.next()
        assertFalse(starts.isStopped(first))
        starts.stop()
        val second = starts.next()
        assertTrue(starts.isStopped(first))
        assertFalse(starts.isStopped(second))
    }
}
