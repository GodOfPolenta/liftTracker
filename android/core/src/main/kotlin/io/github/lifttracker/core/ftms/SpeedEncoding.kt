// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.ftms

import kotlin.math.roundToInt

/**
 * Encodings of a Set Target Speed request tried by the treadmill probe when a machine
 * rejects the standard one. Only [STANDARD] follows FTMS (uint16 little-endian, 0.01 km/h);
 * the others reproduce mistakes seen in some firmwares. A machine that does not use a
 * variant reads it as an invalid or out-of-range speed and rejects it.
 */
enum class SpeedEncoding(
    val label: String,
) {
    STANDARD("u16 LE, 0.01 km/h"),
    TENTHS_U16("u16 LE, 0.1 km/h"),
    TENTHS_U8("u8, 0.1 km/h"),
    HUNDREDTHS_BIG_ENDIAN("u16 BE, 0.01 km/h"),
    ;

    fun encode(speedKmh: Double): ByteArray {
        val op = ControlPoint.OP_SET_TARGET_SPEED.toByte()
        val hundredths = (speedKmh * HUNDREDTHS_PER_KMH).roundToInt()
        val tenths = (speedKmh * TENTHS_PER_KMH).roundToInt()
        require(hundredths in 0..MAX_U16) { "speed out of range: $speedKmh km/h" }
        return when (this) {
            STANDARD -> byteArrayOf(op, low(hundredths), high(hundredths))
            TENTHS_U16 -> byteArrayOf(op, low(tenths), high(tenths))
            TENTHS_U8 -> byteArrayOf(op, low(tenths))
            HUNDREDTHS_BIG_ENDIAN -> byteArrayOf(op, high(hundredths), low(hundredths))
        }
    }

    private companion object {
        const val HUNDREDTHS_PER_KMH = 100.0
        const val TENTHS_PER_KMH = 10.0
        const val MAX_U16 = 0xFFFF
        const val BYTE_MASK = 0xFF
        const val BYTE_BITS = 8

        fun low(v: Int) = (v and BYTE_MASK).toByte()

        fun high(v: Int) = (v shr BYTE_BITS and BYTE_MASK).toByte()
    }
}
