// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.id

import java.security.SecureRandom

/**
 * UUID version 7 (RFC 9562): 48-bit Unix millisecond timestamp followed by random bits.
 * Ids are created on the device that creates a row, so they sort by creation time and
 * never collide when several devices sync.
 */
object UuidV7 {
    private val random = SecureRandom()

    fun generate(nowMillis: Long = System.currentTimeMillis()): String {
        val bytes = ByteArray(16)
        random.nextBytes(bytes)
        for (i in 0 until 6) {
            bytes[i] = (nowMillis ushr (40 - 8 * i)).toByte()
        }
        bytes[6] = ((bytes[6].toInt() and 0x0F) or 0x70).toByte()
        bytes[8] = ((bytes[8].toInt() and 0x3F) or 0x80).toByte()
        return format(bytes)
    }

    /** Milliseconds encoded in a UUIDv7 string. */
    fun timestampOf(uuid: String): Long = uuid.replace("-", "").substring(0, 12).toLong(16)

    private fun format(bytes: ByteArray): String {
        val hex = bytes.joinToString("") { "%02x".format(it) }
        return "${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-" +
            "${hex.substring(16, 20)}-${hex.substring(20)}"
    }
}
