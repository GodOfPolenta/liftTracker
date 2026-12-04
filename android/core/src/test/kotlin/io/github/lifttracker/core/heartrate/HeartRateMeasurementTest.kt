// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.heartrate

import org.junit.jupiter.api.Assertions.assertArrayEquals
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
}
