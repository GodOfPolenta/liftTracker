// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

import java.security.MessageDigest

/** The key a watch makes at its first start (`docs/garmin.md`, "Allowing a watch"). */
object GarminKey {
    private const val LENGTH = 32
    private const val CODE_HEX_DIGITS = 4
    private const val CODES = 10_000
    private const val CODE_DIGITS = 4
    private const val ID_HEX_DIGITS = 12

    fun isValid(key: String): Boolean = key.length == LENGTH && key.all { it in '0'..'9' || it in 'a'..'f' }

    /** The four digits the watch and the phone both show; [key] is valid. */
    fun code(key: String): String {
        val number = key.substring(0, CODE_HEX_DIGITS).toInt(radix = 16)
        return (number % CODES).toString().padStart(CODE_DIGITS, '0')
    }

    /** The id of the watch in `acks` and `heart_acks`, so that the key does not end up in the data. */
    fun watchId(key: String): String =
        MessageDigest
            .getInstance("SHA-256")
            .digest(key.encodeToByteArray())
            .toHexString()
            .substring(0, ID_HEX_DIGITS)
}
