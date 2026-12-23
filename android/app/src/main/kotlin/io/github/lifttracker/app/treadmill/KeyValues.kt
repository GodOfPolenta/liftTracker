// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import android.content.SharedPreferences
import androidx.core.content.edit
import io.github.lifttracker.core.cardio.HeartRange

/** The few texts the treadmill keeps between runs of the app. */
interface KeyValues {
    fun get(key: String): String?

    /** A null value removes the key. */
    fun set(
        key: String,
        value: String?,
    )
}

class PrefsKeyValues(
    private val prefs: SharedPreferences,
) : KeyValues {
    override fun get(key: String): String? = prefs.getString(key, null)

    override fun set(
        key: String,
        value: String?,
    ) = prefs.edit { if (value == null) remove(key) else putString(key, value) }
}

class MemoryKeyValues : KeyValues {
    private val values = mutableMapOf<String, String>()

    override fun get(key: String): String? = values[key]

    override fun set(
        key: String,
        value: String?,
    ) {
        if (value == null) values.remove(key) else values[key] = value
    }
}

data class RememberedTreadmill(
    val id: String,
    val name: String?,
)

/** The last treadmill connected to and the last heart rate range set. */
class TreadmillMemory(
    private val values: KeyValues,
) {
    var treadmill: RememberedTreadmill?
        get() = values.get(KEY_ID)?.let { RememberedTreadmill(it, values.get(KEY_NAME)) }
        set(value) {
            values.set(KEY_ID, value?.id)
            values.set(KEY_NAME, value?.name)
        }

    var range: HeartRange
        get() {
            val default = HeartRange()
            val low = values.get(KEY_LOW)?.toIntOrNull() ?: default.lowBpm
            val high = values.get(KEY_HIGH)?.toIntOrNull() ?: default.highBpm
            val incline = values.get(KEY_INCLINE)?.toDoubleOrNull()?.takeIf { it >= 0 }
            return default
                .copy(maxInclinePercent = incline ?: default.maxInclinePercent)
                .withLow(low)
                .withHigh(high)
        }
        set(value) {
            values.set(KEY_LOW, value.lowBpm.toString())
            values.set(KEY_HIGH, value.highBpm.toString())
            values.set(KEY_INCLINE, value.maxInclinePercent.toString())
        }

    private companion object {
        const val KEY_ID = "treadmill_id"
        const val KEY_NAME = "treadmill_name"
        const val KEY_LOW = "low_bpm"
        const val KEY_HIGH = "high_bpm"
        const val KEY_INCLINE = "max_incline_percent"
    }
}
