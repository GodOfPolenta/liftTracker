// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sound

import io.github.lifttracker.core.watch.WatchSnapshot
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.abs

class RestBeepTest {
    private val samples = RestBeep.samples()

    private fun at(ms: Int) = RestBeep.SAMPLE_RATE * ms / 1000

    private fun peak(
        fromMs: Int,
        toMs: Int,
    ) = (at(fromMs) until at(toMs)).maxOf { abs(samples[it].toInt()) }

    @Test
    fun `lasts two pulses and the gap`() {
        assertEquals(480, RestBeep.DURATION_MS)
        assertEquals(at(RestBeep.DURATION_MS), samples.size)
    }

    @Test
    fun `both pulses are near full scale without clipping`() {
        listOf(peak(20, 160), peak(320, 460)).forEach { assertTrue(it in 29_000 until Short.MAX_VALUE, "$it") }
        assertTrue(samples.all { it > Short.MIN_VALUE && it < Short.MAX_VALUE })
    }

    @Test
    fun `the gap is silent`() {
        assertEquals(0, peak(180, 300))
    }

    @Test
    fun `starts and ends at zero and fades in and out`() {
        assertEquals(0, samples.first().toInt())
        assertEquals(0, samples.last().toInt())
        assertTrue(peak(0, 1) < 8_000)
        assertTrue(peak(479, 480) < 8_000)
    }

    @Test
    fun `rest_beep of the snapshot is read and false when absent`() {
        fun beeps(field: String) =
            WatchSnapshot
                .parse("""{"schema":"lifttracker.watch/1","workout":{"id":"w",$field"exercises":[],"sets":[]}}""")!!
                .workout!!
                .restBeep

        assertTrue(beeps(""""rest_beep":true,"""))
        assertFalse(beeps(""))
    }
}
