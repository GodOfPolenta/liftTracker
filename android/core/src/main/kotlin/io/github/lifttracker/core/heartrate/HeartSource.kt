// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.heartrate

/** Where a heart rate comes from, in order of priority (docs/treadmill.md). */
enum class HeartSource(
    /** The value of `hr_source` in a cardio session. */
    val wire: String,
) {
    WATCH("watch"),
    STRAP("strap"),
    MACHINE("machine"),
}

data class HeartRate(
    val bpm: Int,
    val source: HeartSource,
)

/** The first source with a reading; each argument is null unless its reading is fresh. */
fun chooseHeartRate(
    watch: Int?,
    strap: Int?,
    machine: Int?,
): HeartRate? =
    when {
        watch != null -> HeartRate(watch, HeartSource.WATCH)
        strap != null -> HeartRate(strap, HeartSource.STRAP)
        machine != null -> HeartRate(machine, HeartSource.MACHINE)
        else -> null
    }

/** The last reading of one source, forgotten after [HeartRateMeasurement.STALE_AFTER_MS]. */
class FreshHeartRate {
    private var bpm: Int? = null
    private var atMs = 0L

    /** A null [value] means the source reports that it has no reading. */
    fun set(
        value: Int?,
        atMs: Long,
    ) {
        bpm = value
        this.atMs = atMs
    }

    fun clear() {
        bpm = null
    }

    fun get(nowMs: Long): Int? = bpm.takeIf { nowMs - atMs < HeartRateMeasurement.STALE_AFTER_MS }
}

/** The strongest of the devices seen, given as id to signal strength; never [excluded]. */
fun strongestStrap(
    seen: Map<String, Int>,
    excluded: String?,
): String? =
    seen.entries
        .filterNot { it.key == excluded }
        .maxByOrNull { it.value }
        ?.key
