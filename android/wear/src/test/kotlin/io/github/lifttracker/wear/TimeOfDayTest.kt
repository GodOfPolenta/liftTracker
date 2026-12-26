// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.Instant
import java.time.ZoneId

class TimeOfDayTest {
    @Test
    fun `the time of day follows the 12 or 24 hours of the watch`() {
        val evening = Instant.parse("2026-12-26T17:05:59Z").toEpochMilli()
        val rome = ZoneId.of("Europe/Rome")
        assertEquals("18:05", timeOfDay(evening, rome, hours24 = true))
        assertEquals("6:05", timeOfDay(evening, rome, hours24 = false))
    }
}
