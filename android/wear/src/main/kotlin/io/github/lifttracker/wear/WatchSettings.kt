// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.content.Context
import io.github.lifttracker.core.sensor.RoleCode
import java.security.SecureRandom

/** Settings kept on the watch: random hardware id, role and stream configuration. */
class WatchSettings(
    context: Context,
) {
    private val prefs = context.getSharedPreferences("lifttracker_sensor", Context.MODE_PRIVATE)

    /** 6 random bytes created once, with the locally administered bit set (ble-protocol.md). */
    val hardwareId: ByteArray
        get() {
            prefs.getString(KEY_HARDWARE_ID, null)?.let { return it.hexToByteArray() }
            val id = ByteArray(HARDWARE_ID_SIZE).also { SecureRandom().nextBytes(it) }
            id[0] = ((id[0].toInt() and UNICAST_MASK) or LOCALLY_ADMINISTERED).toByte()
            prefs.edit().putString(KEY_HARDWARE_ID, id.toHexString()).apply()
            return id
        }

    /** `LiftTracker-W-XXXX`, from the last two bytes of the hardware id. */
    val displayName: String
        get() =
            "LiftTracker-W-" +
                hardwareId.copyOfRange(HARDWARE_ID_SIZE - 2, HARDWARE_ID_SIZE).toHexString().uppercase()

    var role: Int
        get() = prefs.getInt(KEY_ROLE, RoleCode.LEFT_WRIST)
        set(value) = prefs.edit().putInt(KEY_ROLE, value).apply()

    var rateHz: Int
        get() = prefs.getInt(KEY_RATE, DEFAULT_RATE_HZ)
        set(value) = prefs.edit().putInt(KEY_RATE, value).apply()

    var samplesPerPacket: Int
        get() = prefs.getInt(KEY_SAMPLES_PER_PACKET, DEFAULT_SAMPLES_PER_PACKET)
        set(value) = prefs.edit().putInt(KEY_SAMPLES_PER_PACKET, value).apply()

    private companion object {
        const val KEY_HARDWARE_ID = "hardware_id"
        const val KEY_ROLE = "role"
        const val KEY_RATE = "rate_hz"
        const val KEY_SAMPLES_PER_PACKET = "samples_per_packet"
        const val HARDWARE_ID_SIZE = 6
        const val UNICAST_MASK = 0xFE
        const val LOCALLY_ADMINISTERED = 0x02
        const val DEFAULT_RATE_HZ = 100
        const val DEFAULT_SAMPLES_PER_PACKET = 10
    }
}
