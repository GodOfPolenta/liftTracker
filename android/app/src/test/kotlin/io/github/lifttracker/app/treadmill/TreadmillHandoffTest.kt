// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.CardioHeader
import io.github.lifttracker.core.cardio.CardioSummary
import io.github.lifttracker.core.cardio.HeartRange
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class TreadmillHandoffTest {
    private val values = MemoryKeyValues()
    private val handoff = TreadmillHandoff(values)
    private val first = SetRef("0190b3a0-0000-7000-8000-000000000001", "0190b3a0-0000-7000-8000-000000000002")
    private val second = SetRef("0190b3a0-0000-7000-8000-000000000003", "0190b3a0-0000-7000-8000-000000000004")

    private fun header(id: String): CardioHeader {
        val at = Instant.parse("2026-12-22T10:00:00Z")
        return CardioHeader(id, "Treadmill", at, CardioSummary(60), at)
    }

    @Test
    fun `only UUIDs make a reference`() {
        assertNotNull(setRef(first.workoutId, first.setId))
        assertNull(setRef(first.workoutId, "set 1"))
        assertNull(setRef(null, first.setId))
        assertNull(setRef("\"}", first.setId))
    }

    @Test
    fun `without a set there is no result`() {
        handoff.started("a")
        assertFalse(handoff.saved(header("a")))
        assertEquals("", handoff.take())
    }

    @Test
    fun `a newer call replaces the waiting one and a null distance is kept`() {
        handoff.open(first, null)
        handoff.open(second, null)
        handoff.started("a")
        assertTrue(handoff.saved(header("a")))
        val result = handoff.take()
        assertTrue(result.contains(second.setId))
        assertTrue(result.contains("\"distance_m\":null"))
    }

    @Test
    fun `opening by hand and discarding clear the waiting set`() {
        handoff.open(first, null)
        handoff.clearPending()
        handoff.started("a")
        assertFalse(handoff.saved(header("a")))

        handoff.open(first, null)
        handoff.started("b")
        handoff.discarded("b")
        handoff.started("c")
        assertFalse(handoff.saved(header("c")))
    }

    @Test
    fun `a set asked for during a session belongs to it, and an empty session gives it back`() {
        handoff.open(first, "a")
        handoff.nothingRecorded("a")
        handoff.started("b")
        assertTrue(handoff.saved(header("b")))
    }

    @Test
    fun `the range and the treadmill are remembered`() {
        val memory = TreadmillMemory(values)
        assertEquals(HeartRange(), memory.range)
        assertNull(memory.treadmill)
        memory.range = HeartRange(130, 150, 6.0)
        memory.treadmill = RememberedTreadmill("id", null)

        assertEquals(HeartRange(130, 150, 6.0), TreadmillMemory(values).range)
        assertEquals(RememberedTreadmill("id", null), TreadmillMemory(values).treadmill)
    }
}
