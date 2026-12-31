// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.HeartRange
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Whether the heart rate range was chosen by the person, and so is not asked about. */
class RangeChoiceTest {
    private val values = MemoryKeyValues()

    @Test
    fun `a fresh install has not chosen a range, and the highest incline does not choose it`() {
        val memory = TreadmillMemory(values)
        assertFalse(memory.rangeChosen)

        memory.range = memory.range.copy(maxInclinePercent = 5.0)

        assertFalse(TreadmillMemory(values).rangeChosen)
        assertEquals(HeartRange(maxInclinePercent = 5.0), TreadmillMemory(values).range)
    }

    @Test
    fun `changing the low or the high value chooses the range`() {
        val low = MemoryKeyValues()
        TreadmillMemory(low).range = HeartRange().withLow(HeartRange.DEFAULT_LOW - 5)
        val high = MemoryKeyValues()
        TreadmillMemory(high).range = HeartRange().withHigh(HeartRange.DEFAULT_HIGH + 5)

        assertTrue(TreadmillMemory(low).rangeChosen)
        assertTrue(TreadmillMemory(high).rangeChosen)
    }

    @Test
    fun `a confirmed range is never asked about again`() {
        TreadmillMemory(values).confirmRange()
        val memory = TreadmillMemory(values)
        assertTrue(memory.rangeChosen)
        assertEquals(HeartRange(), memory.range)

        memory.range = memory.range.copy(maxInclinePercent = 5.0)

        assertTrue(TreadmillMemory(values).rangeChosen)
    }

    @Test
    fun `a range stored by an older version is not asked about`() {
        // The keys of the versions that wrote all three values together.
        values.set("low_bpm", "115")
        values.set("high_bpm", "135")
        values.set("max_incline_percent", "6.0")

        assertTrue(TreadmillMemory(values).rangeChosen)
    }
}
