// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.ftms

import kotlin.math.roundToInt

/**
 * Fitness Machine Control Point requests (FTMS 1.0, section 4.16). The client must
 * subscribe to the control point's indications and send [requestControl] before any other
 * request; the machine answers every request with a [ControlPointResponse].
 */
object ControlPoint {
    const val OP_REQUEST_CONTROL = 0x00
    const val OP_RESET = 0x01
    const val OP_SET_TARGET_SPEED = 0x02
    const val OP_SET_TARGET_INCLINATION = 0x03
    const val OP_SET_TARGET_RESISTANCE = 0x04
    const val OP_START_OR_RESUME = 0x07
    const val OP_STOP_OR_PAUSE = 0x08
    const val OP_RESPONSE = 0x80

    private const val STOP = 0x01
    private const val PAUSE = 0x02
    private const val KMH_PER_MPS = 3.6
    private const val HUNDREDTHS_PER_KMH = 100.0
    private const val TENTHS_PER_PERCENT = 10.0
    private const val TENTHS_PER_LEVEL = 10.0
    private const val BYTE_BITS = 8
    private const val BYTE_MASK = 0xFF
    private const val MAX_U16 = 0xFFFF

    fun requestControl(): ByteArray = byteArrayOf(OP_REQUEST_CONTROL.toByte())

    fun reset(): ByteArray = byteArrayOf(OP_RESET.toByte())

    fun startOrResume(): ByteArray = byteArrayOf(OP_START_OR_RESUME.toByte())

    fun stop(): ByteArray = byteArrayOf(OP_STOP_OR_PAUSE.toByte(), STOP.toByte())

    fun pause(): ByteArray = byteArrayOf(OP_STOP_OR_PAUSE.toByte(), PAUSE.toByte())

    /** Target speed in m/s, sent in units of 0.01 km/h. */
    fun setTargetSpeed(speedMps: Double): ByteArray {
        val units = (speedMps * KMH_PER_MPS * HUNDREDTHS_PER_KMH).roundToInt()
        require(units in 0..MAX_U16) { "speed out of range: $speedMps m/s" }
        return withU16(OP_SET_TARGET_SPEED, units)
    }

    /** Target inclination in percent, sent in units of 0.1 %. */
    fun setTargetInclination(percent: Double): ByteArray {
        val units = (percent * TENTHS_PER_PERCENT).roundToInt()
        require(units in Short.MIN_VALUE..Short.MAX_VALUE) { "inclination out of range: $percent %" }
        return withU16(OP_SET_TARGET_INCLINATION, units and MAX_U16)
    }

    /** Target resistance level, sent in units of 0.1. */
    fun setTargetResistance(level: Double): ByteArray {
        val units = (level * TENTHS_PER_LEVEL).roundToInt()
        require(units in Short.MIN_VALUE..Short.MAX_VALUE) { "resistance out of range: $level" }
        return withU16(OP_SET_TARGET_RESISTANCE, units and MAX_U16)
    }

    private fun withU16(
        op: Int,
        value: Int,
    ) = byteArrayOf(op.toByte(), (value and BYTE_MASK).toByte(), (value shr BYTE_BITS and BYTE_MASK).toByte())
}

/** Result codes of a control point response. */
enum class ControlPointResult(
    val code: Int,
) {
    SUCCESS(0x01),
    NOT_SUPPORTED(0x02),
    INVALID_PARAMETER(0x03),
    OPERATION_FAILED(0x04),
    CONTROL_NOT_PERMITTED(0x05),
    UNKNOWN(-1),
    ;

    companion object {
        fun of(code: Int): ControlPointResult = entries.firstOrNull { it.code == code } ?: UNKNOWN
    }
}

/** A control point indication answering the request with opcode [requestOp]. */
data class ControlPointResponse(
    val requestOp: Int,
    val result: ControlPointResult,
) {
    companion object {
        private const val RESPONSE_SIZE = 3

        /** Parses a response indication, or returns null when the value is not a response. */
        fun parse(value: ByteArray): ControlPointResponse? {
            val r = ByteReader(value)
            if (r.remaining < RESPONSE_SIZE || r.u8() != ControlPoint.OP_RESPONSE) return null
            return ControlPointResponse(r.u8(), ControlPointResult.of(r.u8()))
        }
    }
}
