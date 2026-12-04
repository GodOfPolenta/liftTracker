// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.heartrate

/** Encoder of the Heart Rate Measurement characteristic (0x2A37); see `docs/ble-protocol.md`. */
object HeartRateMeasurement {
    /** A reading older than this is considered lost. */
    const val STALE_AFTER_MS = 10_000L

    /** Flags: sensor contact supported and detected, 8-bit value. */
    const val FLAGS_CONTACT: Byte = 0x06

    /** Flags: sensor contact supported, not detected, 8-bit value. */
    const val FLAGS_NO_CONTACT: Byte = 0x04

    private const val MAX_BPM = 255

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
