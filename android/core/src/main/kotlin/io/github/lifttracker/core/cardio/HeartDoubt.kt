// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.cardio

/**
 * Whether the heart rate may be wrong after a sudden fall, so that the incline must not be raised
 * (docs/treadmill.md, "Reading in doubt"). Its memory outlasts the times without readings.
 */
internal class HeartDoubt {
    /** A sudden fall that has not recovered yet. */
    var fell = false
        private set

    /** The value it fell from, while [fell]. */
    private var peak = 0.0

    private var topSpeed: Double? = null
    private var topIncline: Double? = null
    private var easedMs: Long? = null

    /** Time and value of the readings of the last 15 s. */
    private val readings = ArrayDeque<Pair<Long, Int>>()

    /** The mean at each of the last 60 ticks with a reading. */
    private val means = ArrayDeque<Double>()

    /** The belt became easier less than 120 s ago: the pulse falls for real. */
    fun easing(atMs: Long): Boolean = easedMs.let { it != null && atMs - it < EASING_MS }

    fun clear() {
        fell = false
        topSpeed = null
        topIncline = null
        easedMs = null
        readings.clear()
        means.clear()
    }

    /** Once per tick with the belt moving, also without a reading. */
    fun feed(input: InclineInput) {
        follow(input)
        val bpm = input.bpm ?: return
        readings.addLast(input.atMs to bpm)
        while (readings.first().first <= input.atMs - WINDOW_MS) readings.removeFirst()
        if (readings.size < MIN_READINGS) return
        val now = readings.sumOf { it.second }.toDouble() / readings.size
        if (fell && now >= peak - RECOVERED_BPM) fell = false
        if (easing(input.atMs)) return
        means.addLast(now)
        if (means.size > PEAK_TICKS) means.removeFirst()
        val highest = means.max()
        if (!fell && highest - now > FALL_BPM) {
            fell = true
            peak = highest
        }
    }

    /** Speed and incline are compared with the highest since the belt last became easier. */
    private fun follow(input: InclineInput) {
        val speed = input.speedMps
        val incline = input.inclinePercent
        val slower = dropped(topSpeed, speed, SLOWER_MPS)
        val flatter = dropped(topIncline, incline, FLATTER_PERCENT)
        topSpeed = top(topSpeed, speed, slower)
        topIncline = top(topIncline, incline, flatter)
        if (slower || flatter) {
            easedMs = input.atMs
            means.clear()
        }
    }

    private fun dropped(
        top: Double?,
        value: Double?,
        by: Double,
    ) = top != null && value != null && top - value >= by - EPSILON

    private fun top(
        top: Double?,
        value: Double?,
        dropped: Boolean,
    ): Double? =
        when {
            value == null -> top
            top == null || dropped -> value
            else -> maxOf(top, value)
        }

    private companion object {
        const val WINDOW_MS = 15_000L
        const val EASING_MS = 120_000L
        const val MIN_READINGS = 10
        const val PEAK_TICKS = 60
        const val FALL_BPM = 15.0
        const val RECOVERED_BPM = 10.0
        const val SLOWER_MPS = 0.1
        const val FLATTER_PERCENT = 0.5
        const val EPSILON = 1e-6
    }
}
