// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import android.content.SharedPreferences
import androidx.core.content.edit
import io.github.lifttracker.core.cardio.HeartRange
import io.github.lifttracker.core.ftms.MachineKind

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

/** The last machine of each kind connected to, what it refused and the last heart rate range set. */
class TreadmillMemory(
    private val values: KeyValues,
) {
    var treadmill: RememberedTreadmill?
        get() = machine(MachineKind.TREADMILL)
        set(value) = keep(MachineKind.TREADMILL, value)

    /** The kind connected to last. */
    val lastKind: MachineKind
        get() = values.get(KEY_LAST_KIND)?.let(MachineKind::of) ?: MachineKind.TREADMILL

    fun machine(kind: MachineKind): RememberedTreadmill? =
        values.get(idKey(kind))?.let { RememberedTreadmill(it, values.get(nameKey(kind))) }

    fun connected(
        kind: MachineKind,
        machine: RememberedTreadmill,
    ) {
        keep(kind, machine)
        values.set(KEY_LAST_KIND, kind.wire)
    }

    /** The machine once answered that it does not support setting the resistance. */
    fun refusesResistance(id: String): Boolean = values.get(KEY_NO_RESISTANCE + id) != null

    fun rememberResistanceRefused(id: String) = values.set(KEY_NO_RESISTANCE + id, "1")

    private fun keep(
        kind: MachineKind,
        machine: RememberedTreadmill?,
    ) {
        values.set(idKey(kind), machine?.id)
        values.set(nameKey(kind), machine?.name)
    }

    // The treadmill keys are the ones it has always had.
    private fun idKey(kind: MachineKind) = "${kind.wire}_id"

    private fun nameKey(kind: MachineKind) = "${kind.wire}_name"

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
        const val KEY_LAST_KIND = "last_kind"
        const val KEY_NO_RESISTANCE = "no_resistance_"
        const val KEY_LOW = "low_bpm"
        const val KEY_HIGH = "high_bpm"
        const val KEY_INCLINE = "max_incline_percent"
    }
}
