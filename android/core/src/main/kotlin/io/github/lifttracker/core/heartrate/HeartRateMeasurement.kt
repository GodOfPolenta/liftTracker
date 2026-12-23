// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.heartrate

/** Encoder and decoder of the Heart Rate Measurement characteristic (0x2A37); see `docs/ble-protocol.md`. */
object HeartRateMeasurement {
    /** A reading older than this is considered lost. */
    const val STALE_AFTER_MS = 10_000L

    /** Flags: sensor contact supported and detected, 8-bit value. */
    const val FLAGS_CONTACT: Byte = 0x06

    /** Flags: sensor contact supported, not detected, 8-bit value. */
    const val FLAGS_NO_CONTACT: Byte = 0x04

    private const val MAX_BPM = 255
    private const val BYTE_BITS = 8
    private const val BYTE_MASK = 0xFF
    private const val FLAG_U16 = 0x01
    private const val SIZE_U8 = 2
    private const val SIZE_U16 = 3
    private const val FLAG_CONTACT_DETECTED = 0x02
    private const val FLAG_CONTACT_SUPPORTED = 0x04

    /**
     * The bpm of a received value, or null when it is no reading: the sensor supports contact
     * detection and has no contact, the value is 0, or the bytes are too few.
     */
    fun parse(value: ByteArray): Int? {
        if (value.isEmpty()) return null
        val flags = value[0].toInt() and BYTE_MASK
        val noContact = flags and FLAG_CONTACT_SUPPORTED != 0 && flags and FLAG_CONTACT_DETECTED == 0
        val wide = flags and FLAG_U16 != 0
        if (noContact || value.size < if (wide) SIZE_U16 else SIZE_U8) return null
        val low = value[1].toInt() and BYTE_MASK
        val bpm = if (wide) low or (value[2].toInt() and BYTE_MASK shl BYTE_BITS) else low
        return bpm.takeIf { it > 0 }
    }

    /**
     * Two bytes: flags and bpm. Fresh reading (age below [STALE_AFTER_MS]) gives `[0x06, bpm]`
     * with bpm clamped to 1..255, otherwise `[0x04, 0]`.
     */
    fun encode(
        bpm: Int,
        ageMs: Long,
    ): ByteArray =
        if (ageMs in 0 until STALE_AFTER_MS) {
            byteArrayOf(FLAGS_CONTACT, bpm.coerceIn(1, MAX_BPM).toByte())
        } else {
            byteArrayOf(FLAGS_NO_CONTACT, 0)
        }
}
