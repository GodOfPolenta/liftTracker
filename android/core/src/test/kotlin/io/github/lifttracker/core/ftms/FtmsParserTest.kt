// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.ftms

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class FtmsParserTest {
    private fun bytes(vararg values: Int) = ByteArray(values.size) { values[it].toByte() }

    @Test
    fun `speed only, flags zero`() {
        // flags 0x0000, speed 1000 = 10.00 km/h
        val data = TreadmillData.parse(bytes(0x00, 0x00, 0xE8, 0x03))
        assertEquals(10.0 / 3.6, data.speedMps!!, 1e-9)
        assertNull(data.totalDistanceM)
    }

    @Test
    fun `more data bit means no speed`() {
        val data = TreadmillData.parse(bytes(0x01, 0x00))
        assertNull(data.speedMps)
    }

    @Test
    fun `speed, distance, inclination, energy and elapsed time`() {
        // flags: total distance (bit 2), inclination (3), expended energy (7), elapsed time (10)
        val flags = (1 shl 2) or (1 shl 3) or (1 shl 7) or (1 shl 10)
        val data =
            TreadmillData.parse(
                bytes(
                    flags and 0xFF,
                    flags shr 8,
                    0x2C,
                    0x01, // speed 300 = 3.00 km/h
                    0x10,
                    0x27,
                    0x00, // distance 10000 m
                    0xEC,
                    0xFF, // inclination -20 = -2.0 %
                    0x05,
                    0x00, // ramp angle 0.5 deg
                    0x64,
                    0x00, // total energy 100 kcal
                    0xFF,
                    0xFF, // per hour: not available
                    0xFF, // per minute: not available
                    0x3C,
                    0x00, // elapsed 60 s
                ),
            )
        assertEquals(3.0 / 3.6, data.speedMps!!, 1e-9)
        assertEquals(10000, data.totalDistanceM)
        assertEquals(-2.0, data.inclinationPercent!!, 1e-9)
        assertEquals(0.5, data.rampAngleDeg!!, 1e-9)
        assertEquals(100, data.totalEnergyKcal)
        assertEquals(60, data.elapsedTimeS)
    }

    @Test
    fun `truncated value is rejected`() {
        assertThrows<MalformedFtmsData> { TreadmillData.parse(bytes(0x04, 0x00, 0x2C, 0x01, 0x10)) }
    }

    @Test
    fun `machine features`() {
        // features: total distance (2), inclination (3), elapsed time (12); targets: speed (0), inclination (1)
        val f = (1 shl 2) or (1 shl 3) or (1 shl 12)
        val features =
            MachineFeatures.parse(
                bytes(f and 0xFF, (f shr 8) and 0xFF, 0, 0, 0x03, 0, 0, 0),
            )
        assertEquals(
            setOf(MachineFeature.TOTAL_DISTANCE, MachineFeature.INCLINATION, MachineFeature.ELAPSED_TIME),
            features.features,
        )
        assertEquals(setOf(TargetSetting.SPEED, TargetSetting.INCLINATION), features.targetSettings)
    }

    @Test
    fun `speed and inclination ranges`() {
        val speed = SpeedRange.parse(bytes(0x64, 0x00, 0x40, 0x06, 0x0A, 0x00))
        assertEquals(1.0 / 3.6, speed.minMps, 1e-9)
        assertEquals(16.0 / 3.6, speed.maxMps, 1e-9)
        val incline = InclinationRange.parse(bytes(0x00, 0x00, 0x96, 0x00, 0x0A, 0x00))
        assertEquals(15.0, incline.maxPercent, 1e-9)
        assertEquals(1.0, incline.incrementPercent, 1e-9)
    }

    @Test
    fun `known names and hex`() {
        assertEquals("Treadmill Data", Ftms.nameOf(Ftms.TREADMILL_DATA))
        assertNull(Ftms.nameOf("4ff20001-c796-44ac-b4b4-f42325e1e2ac"))
        assertEquals("01 ab ff", bytes(0x01, 0xAB, 0xFF).toHex())
    }
}

class ControlPointTest {
    @Test
    fun `requests are encoded little-endian`() {
        assertEquals("00", ControlPoint.requestControl().toHex())
        // 10 km/h = 1000 = 0x03e8
        assertEquals("02 e8 03", ControlPoint.setTargetSpeed(10.0 / 3.6).toHex())
        // -1.5 % = -15 = 0xfff1
        assertEquals("03 f1 ff", ControlPoint.setTargetInclination(-1.5).toHex())
        assertEquals("08 01", ControlPoint.stop().toHex())
    }

    @Test
    fun `responses are parsed`() {
        val ok = ControlPointResponse.parse(byteArrayOf(0x80.toByte(), 0x02, 0x01))
        assertEquals(ControlPointResponse(ControlPoint.OP_SET_TARGET_SPEED, ControlPointResult.SUCCESS), ok)
        val denied = ControlPointResponse.parse(byteArrayOf(0x80.toByte(), 0x00, 0x05))
        assertEquals(ControlPointResult.CONTROL_NOT_PERMITTED, denied?.result)
        assertNull(ControlPointResponse.parse(byteArrayOf(0x02, 0x00)))
    }
}

class SpeedEncodingTest {
    @Test
    fun `speed variants encode 4_1 km per h`() {
        assertEquals("02 9a 01", SpeedEncoding.STANDARD.encode(4.1).toHex())
        assertEquals("02 29 00", SpeedEncoding.TENTHS_U16.encode(4.1).toHex())
        assertEquals("02 29", SpeedEncoding.TENTHS_U8.encode(4.1).toHex())
        assertEquals("02 01 9a", SpeedEncoding.HUNDREDTHS_BIG_ENDIAN.encode(4.1).toHex())
        assertEquals(ControlPoint.setTargetSpeed(4.1 / 3.6).toHex(), SpeedEncoding.STANDARD.encode(4.1).toHex())
    }
}
