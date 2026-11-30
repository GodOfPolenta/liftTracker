// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sensor

import kotlin.math.roundToInt

/** One IMU sample in raw counts, as carried by a `data` packet. */
data class RawSample(
    val tUs: Long,
    val ax: Int,
    val ay: Int,
    val az: Int,
    val gx: Int,
    val gy: Int,
    val gz: Int,
)

/** A decoded `data` notification. */
data class DataPacket(
    val packetSeq: Int,
    val firstSampleIndex: Long,
    val samples: List<RawSample>,
) {
    /** Encodes the packet; `t_us` keeps its low 32 bits. */
    fun encode(): ByteArray {
        require(samples.size in 1..SensorProtocol.MAX_SAMPLES_PER_PACKET) { "1 to 14 samples per packet" }
        val w = ByteWriter(SensorProtocol.HEADER_SIZE + samples.size * SensorProtocol.SAMPLE_SIZE)
        w.u8(SensorProtocol.PROTOCOL_VERSION)
        w.u8(samples.size)
        w.u16(packetSeq)
        w.u32(firstSampleIndex)
        samples.forEach { s ->
            w.u32(s.tUs)
            listOf(s.ax, s.ay, s.az, s.gx, s.gy, s.gz).forEach(w::s16)
        }
        return w.bytes
    }

    companion object {
        fun decode(value: ByteArray): DataPacket {
            val r = LeReader(value)
            val version = r.u8()
            require(version == SensorProtocol.PROTOCOL_VERSION) { "unsupported protocol version $version" }
            val count = r.u8()
            val seq = r.u16()
            val first = r.u32()
            val samples = List(count) { RawSample(r.u32(), r.s16(), r.s16(), r.s16(), r.s16(), r.s16(), r.s16()) }
            return DataPacket(seq, first, samples)
        }

        /** Samples that fit in one notification for a given ATT MTU. */
        fun samplesForMtu(mtu: Int): Int =
            ((mtu - ATT_OVERHEAD - SensorProtocol.HEADER_SIZE) / SensorProtocol.SAMPLE_SIZE)
                .coerceIn(1, SensorProtocol.MAX_SAMPLES_PER_PACKET)

        private const val ATT_OVERHEAD = 3
    }
}

/** Converts SI values to the raw counts of the configured full scale (clamped to i16). */
object Counts {
    fun accel(mps2: Float): Int =
        clamp(mps2 / (SensorProtocol.G0 * SensorProtocol.ACCEL_RANGE_G) * SensorProtocol.COUNTS_FULL_SCALE)

    fun gyro(radPerS: Float): Int =
        clamp(Math.toDegrees(radPerS.toDouble()) / SensorProtocol.GYRO_RANGE_DPS * SensorProtocol.COUNTS_FULL_SCALE)

    private fun clamp(value: Double): Int =
        value.roundToInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt())
}

/** `status` characteristic value. */
data class SensorStatus(
    val firmwareVersion: Triple<Int, Int, Int>,
    val hardwareId: ByteArray,
    val state: Int,
    val role: Int,
    val batteryMv: Int,
    val flags: Int,
    val fifoOverflows: Long,
    val deviceKind: Int,
) {
    fun encode(): ByteArray {
        val w = ByteWriter(STATUS_SIZE)
        w.u8(SensorProtocol.PROTOCOL_VERSION)
        w.u8(firmwareVersion.first)
        w.u8(firmwareVersion.second)
        w.u8(firmwareVersion.third)
        require(hardwareId.size == HARDWARE_ID_SIZE) { "hardware id must be 6 bytes" }
        hardwareId.forEach { w.u8(it.toInt()) }
        w.u8(state)
        w.u8(role)
        w.u16(batteryMv)
        w.u8(flags)
        w.u32(fifoOverflows)
        w.u8(deviceKind)
        return w.bytes
    }

    override fun equals(other: Any?): Boolean =
        other is SensorStatus &&
            firmwareVersion == other.firmwareVersion &&
            hardwareId.contentEquals(other.hardwareId) &&
            state == other.state &&
            role == other.role &&
            batteryMv == other.batteryMv &&
            flags == other.flags &&
            fifoOverflows == other.fifoOverflows &&
            deviceKind == other.deviceKind

    override fun hashCode(): Int = hardwareId.contentHashCode() * HASH_PRIME + state

    companion object {
        const val STATUS_SIZE = 20
        const val HARDWARE_ID_SIZE = 6
        private const val HASH_PRIME = 31

        fun decode(value: ByteArray): SensorStatus {
            val r = LeReader(value)
            r.u8()
            val fw = Triple(r.u8(), r.u8(), r.u8())
            val id = ByteArray(HARDWARE_ID_SIZE) { r.u8().toByte() }
            val state = r.u8()
            val role = r.u8()
            val battery = r.u16()
            val flags = r.u8()
            val overflows = r.u32()
            val kind = if (r.remaining > 0) r.u8() else DeviceKind.ESP32
            return SensorStatus(fw, id, state, role, battery, flags, overflows, kind)
        }
    }
}

/** A `control` command as written by the central: opcode and payload. */
class Command(
    val opcode: Int,
    val payload: ByteArray,
) {
    fun reader() = LeReader(payload)

    companion object {
        fun decode(value: ByteArray): Command? =
            if (value.isEmpty()) null else Command(value[0].toInt() and BYTE_MASK, value.copyOfRange(1, value.size))

        fun response(
            opcode: Int,
            result: Int,
            payload: ByteArray = ByteArray(0),
        ): ByteArray = byteArrayOf((opcode or SensorProtocol.RESPONSE_FLAG).toByte(), result.toByte()) + payload

        private const val BYTE_MASK = 0xFF
    }
}

/** Builds the `TIME_SYNC` response payload: the token echoed and the sensor time in µs. */
fun timeSyncPayload(
    token: Long,
    sensorTimeUs: Long,
): ByteArray {
    val w = ByteWriter(TIME_SYNC_PAYLOAD_SIZE)
    w.u32(token)
    w.u64(sensorTimeUs)
    return w.bytes
}

private const val TIME_SYNC_PAYLOAD_SIZE = 12
