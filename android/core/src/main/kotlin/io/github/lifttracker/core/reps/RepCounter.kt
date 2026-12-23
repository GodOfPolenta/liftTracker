// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.reps

/** Reps of the last set found; times are those of the samples, in seconds. */
data class RepCount(
    val reps: Int,
    val startS: Double,
    val endS: Double,
    val score: Double,
)

/** Counts the reps of a set from an IMU on the wrist (`docs/rep-counting.md`). Not thread-safe. */
class RepCounter {
    fun clear(): Unit = TODO()

    /** [sample]: acceleration with gravity in m/s², then angular velocity in rad/s (6 values, copied). */
    fun add(
        tS: Double,
        sample: DoubleArray,
    ): Unit = TODO()

    /** The set that ended last, or null when nothing looks like one. */
    fun count(): RepCount? = TODO()
}
