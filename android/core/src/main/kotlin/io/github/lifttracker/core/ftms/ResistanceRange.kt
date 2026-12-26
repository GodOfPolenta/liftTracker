// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.ftms

import kotlin.math.floor
import kotlin.math.roundToInt

/** Supported Resistance Level Range (2ad6), in levels. */
data class ResistanceRange(
    val min: Double,
    val max: Double,
    val increment: Double,
) {
    val isUsable: Boolean get() = max > min && increment > 0

    companion object {
        private const val TENTHS = 10.0

        fun parse(value: ByteArray): ResistanceRange {
            val r = ByteReader(value)
            return ResistanceRange(r.s16() / TENTHS, r.s16() / TENTHS, r.u16() / TENTHS)
        }
    }
}

private const val SHARE = 20
private const val TENTHS = 10.0
private const val ROUNDING = 1e-9

/**
 * The level to send for one press: one step of the app from the value the machine reports, else from
 * the last one accepted; with neither, the lowest. A step is the machine's, at least 1, or a twentieth
 * of the range when that is more. [range] must be usable.
 */
fun nextLevel(
    range: ResistanceRange,
    reported: Double?,
    lastAccepted: Double?,
    up: Boolean,
): Double {
    val from = reported ?: lastAccepted ?: return range.min
    val twentieth = floor((range.max - range.min) / SHARE / range.increment + ROUNDING) * range.increment
    val step = maxOf(range.increment, 1.0, twentieth)
    val target = if (up) from + step else from - step
    // A multiple of the machine's step, counted from the lowest.
    val level = range.min + ((target - range.min) / range.increment).roundToInt() * range.increment
    return (level.coerceIn(range.min, range.max) * TENTHS).roundToInt() / TENTHS
}

/**
 * The level a machine means by [raw]: some report ten times the level, seen by being above the
 * highest one [range] declares while their tenth is within it.
 */
fun scaledLevel(
    raw: Double,
    range: ResistanceRange?,
): Double = if (range != null && raw > range.max && raw / TENTHS in range.min..range.max) raw / TENTHS else raw
