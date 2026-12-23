// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.heartrate

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class HeartRateMeasurementTest {
    @Test
    fun `fresh reading has contact flags and the bpm`() {
        assertArrayEquals(byteArrayOf(0x06, 72), HeartRateMeasurement.encode(72, 500))
        assertArrayEquals(byteArrayOf(0x06, 72), HeartRateMeasurement.encode(72, 9_999))
    }

    @Test
    fun `stale reading reports no contact and zero`() {
        assertArrayEquals(byteArrayOf(0x04, 0), HeartRateMeasurement.encode(72, 10_000))
        assertArrayEquals(byteArrayOf(0x04, 0), HeartRateMeasurement.encode(72, 60_000))
    }

    @Test
    fun `bpm is clamped to 1 through 255`() {
        assertArrayEquals(byteArrayOf(0x06, 1), HeartRateMeasurement.encode(0, 0))
        assertArrayEquals(byteArrayOf(0x06, 0xFF.toByte()), HeartRateMeasurement.encode(300, 0))
        assertArrayEquals(byteArrayOf(0x06, 0xFF.toByte()), HeartRateMeasurement.encode(255, 0))
    }

    private fun parse(vararg bytes: Int) = HeartRateMeasurement.parse(ByteArray(bytes.size) { bytes[it].toByte() })

    @Test
    fun `reads 8 and 16 bit values`() {
        assertEquals(72, parse(0x00, 72))
        assertEquals(200, parse(0x06, 200))
        assertEquals(300, parse(0x01, 0x2C, 0x01))
        // Energy and RR intervals after the value are ignored.
        assertEquals(72, parse(0x18, 72, 1, 0, 2, 0))
    }

    @Test
    fun `no contact, zero and short values are no reading`() {
        assertNull(parse(0x04, 72))
        assertNull(parse(0x00, 0))
        assertNull(parse(0x01, 72))
        assertNull(parse(0x00))
        assertNull(parse())
    }

    @Test
    fun `the first source with a reading wins`() {
        assertEquals(HeartRate(1, HeartSource.WATCH), chooseHeartRate(1, 2, 3))
        assertEquals(HeartRate(2, HeartSource.STRAP), chooseHeartRate(null, 2, 3))
        assertEquals(HeartRate(3, HeartSource.MACHINE), chooseHeartRate(null, null, 3))
        assertNull(chooseHeartRate(null, null, null))
    }

    @Test
    fun `a reading lasts 10 seconds and no contact ends it`() {
        val fresh = FreshHeartRate()
        fresh.set(100, 1_000)
        assertEquals(100, fresh.get(10_999))
        assertNull(fresh.get(11_000))
        fresh.set(null, 2_000)
        assertNull(fresh.get(2_000))
    }

    @Test
    fun `the strongest strap is taken, never the treadmill`() {
        val seen = mapOf("treadmill" to -30, "near" to -50, "far" to -80)
        assertEquals("near", strongestStrap(seen, "treadmill"))
        assertNull(strongestStrap(mapOf("treadmill" to -30), "treadmill"))
    }
}
