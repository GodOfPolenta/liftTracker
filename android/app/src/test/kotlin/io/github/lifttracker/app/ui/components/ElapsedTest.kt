// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.components

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ElapsedTest {
    @Test
    fun `formats minutes and seconds below one hour`() {
        assertEquals("00:00", formatElapsed(0))
        assertEquals("00:07", formatElapsed(7))
        assertEquals("05:07", formatElapsed(307))
        assertEquals("59:59", formatElapsed(3599))
    }

    @Test
    fun `formats hours from one hour on`() {
        assertEquals("1:00:00", formatElapsed(3600))
        assertEquals("1:05:07", formatElapsed(3907))
        assertEquals("12:00:01", formatElapsed(43_201))
    }

    @Test
    fun `negative values count as zero`() {
        assertEquals("00:00", formatElapsed(-5))
        assertEquals(0L, elapsedSeconds(10_000, 5_000))
    }

    @Test
    fun `elapsed seconds are whole seconds`() {
        assertEquals(2L, elapsedSeconds(1_000, 3_999))
    }

    @Test
    fun `avatar hue is stable and in range`() {
        val hue = avatarHue("Marco")
        assertEquals(hue, avatarHue("  marco "), 0f)
        assertTrue(hue in 0f..359f)
    }

    @Test
    fun `avatar initial handles blank names`() {
        assertEquals("M", avatarInitial(" marco"))
        assertEquals("?", avatarInitial("  "))
    }
}
