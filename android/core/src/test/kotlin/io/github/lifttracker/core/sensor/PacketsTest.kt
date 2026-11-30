// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sensor

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class PacketsTest {
    @Test
    fun `data packet round trip keeps the low 32 bits of t_us`() {
        val samples =
            listOf(
                RawSample(0x1_0000_0010L, 1, -2, 2048, -32768, 32767, 0),
                RawSample(5_010L, 3, 4, 5, 6, 7, 8),
            )
        val packet = DataPacket(packetSeq = 65535, firstSampleIndex = 4_000_000_000L, samples = samples)
        val bytes = packet.encode()
        assertEquals(8 + 2 * 16, bytes.size)
        val decoded = DataPacket.decode(bytes)
        assertEquals(65535, decoded.packetSeq)
        assertEquals(4_000_000_000L, decoded.firstSampleIndex)
        assertEquals(0x10L, decoded.samples[0].tUs)
        assertEquals(samples[0].copy(tUs = 0x10L), decoded.samples[0])
        assertEquals(samples[1], decoded.samples[1])
    }

    @Test
    fun `samples per packet follow the MTU`() {
        assertEquals(14, DataPacket.samplesForMtu(247))
        assertEquals(1, DataPacket.samplesForMtu(23))
        assertEquals(10, DataPacket.samplesForMtu(171))
    }

    @Test
    fun `SI values convert to counts at 16 g and 2000 dps`() {
        assertEquals(2048, Counts.accel(9.80665f))
        assertEquals(32767, Counts.accel(1000f))
        assertEquals(-32768, Counts.accel(-1000f))
        assertEquals(1638, Counts.gyro(Math.toRadians(100.0).toFloat()))
    }

    @Test
    fun `status round trip and old short status`() {
        val status =
            SensorStatus(
                firmwareVersion = Triple(0, 1, 0),
                hardwareId = byteArrayOf(0x02, 0x11, 0x22, 0x33, 0x44, 0x55),
                state = SensorState.STREAMING,
                role = RoleCode.LEFT_WRIST,
                batteryMv = 3920,
                flags = 1,
                fifoOverflows = 7,
                deviceKind = DeviceKind.WATCH,
            )
        val bytes = status.encode()
        assertEquals(20, bytes.size)
        assertEquals(status, SensorStatus.decode(bytes))
        assertEquals(DeviceKind.ESP32, SensorStatus.decode(bytes.copyOf(19)).deviceKind)
    }

    @Test
    fun `commands and responses`() {
        val cmd = Command.decode(byteArrayOf(0x09, 0x11, 0x00, 0x00, 0x00))!!
        assertEquals(Opcode.TIME_SYNC, cmd.opcode)
        assertEquals(17L, cmd.reader().u32())
        val response = Command.response(Opcode.TIME_SYNC, ResultCode.OK, timeSyncPayload(17, 0x1_0000_0002L))
        assertArrayEquals(
            byteArrayOf(0x89.toByte(), 0x00, 0x11, 0, 0, 0, 0x02, 0, 0, 0, 0x01, 0, 0, 0),
            response,
        )
    }
}
