// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.id

import java.security.SecureRandom

/**
 * UUID version 7 (RFC 9562): 48-bit Unix millisecond timestamp followed by random bits.
 * Ids are created on the device that creates a row, so they sort by creation time and
 * never collide when several devices sync.
 */
object UuidV7 {
    private const val BYTES = 16
    private const val TIMESTAMP_BYTES = 6
    private const val TIMESTAMP_HEX_DIGITS = 12
    private const val BITS_PER_BYTE = 8
    private const val HEX_RADIX = 16
    private const val VERSION_BYTE = 6
    private const val VERSION_7 = 0x70
    private const val VARIANT_BYTE = 8
    private const val VARIANT_RFC = 0x80
    private const val LOW_NIBBLE = 0x0F
    private const val LOW_SIX_BITS = 0x3F

    /** Hex-string offsets of the four dashes of the canonical 8-4-4-4-12 form. */
    private val DASH_POSITIONS = intArrayOf(8, 12, 16, 20)

    private val random = SecureRandom()

    fun generate(nowMillis: Long = System.currentTimeMillis()): String {
        val bytes = ByteArray(BYTES)
        random.nextBytes(bytes)
        for (i in 0 until TIMESTAMP_BYTES) {
            val shift = BITS_PER_BYTE * (TIMESTAMP_BYTES - 1 - i)
            bytes[i] = (nowMillis ushr shift).toByte()
        }
        bytes[VERSION_BYTE] = ((bytes[VERSION_BYTE].toInt() and LOW_NIBBLE) or VERSION_7).toByte()
        bytes[VARIANT_BYTE] = ((bytes[VARIANT_BYTE].toInt() and LOW_SIX_BITS) or VARIANT_RFC).toByte()
        return format(bytes)
    }

    /** Milliseconds encoded in a UUIDv7 string. */
    fun timestampOf(uuid: String): Long = uuid.replace("-", "").substring(0, TIMESTAMP_HEX_DIGITS).toLong(HEX_RADIX)

    private fun format(bytes: ByteArray): String {
        val hex = StringBuilder(bytes.joinToString("") { "%02x".format(it) })
        for (pos in DASH_POSITIONS.reversed()) hex.insert(pos, '-')
        return hex.toString()
    }
}
