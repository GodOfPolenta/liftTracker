// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.cardio

/** The heart rate range to hold and the highest incline allowed for it (docs/treadmill.md). */
data class HeartRange(
    val lowBpm: Int = DEFAULT_LOW,
    val highBpm: Int = DEFAULT_HIGH,
    val maxInclinePercent: Double = DEFAULT_MAX_INCLINE,
) {
    /** Within 80 to 200 bpm; [highBpm] is pushed up to stay [MIN_WIDTH] above. */
    fun withLow(bpm: Int): HeartRange {
        val low = bpm.coerceIn(MIN_BPM, MAX_BPM - MIN_WIDTH)
        return copy(lowBpm = low, highBpm = highBpm.coerceIn(low + MIN_WIDTH, MAX_BPM))
    }

    /** Within 80 to 200 bpm; [lowBpm] is pushed down to stay [MIN_WIDTH] below. */
    fun withHigh(bpm: Int): HeartRange {
        val high = bpm.coerceIn(MIN_BPM + MIN_WIDTH, MAX_BPM)
        return copy(highBpm = high, lowBpm = lowBpm.coerceIn(MIN_BPM, high - MIN_WIDTH))
    }

    /** Never below 0 or above the machine's own maximum. */
    fun withMaxIncline(
        percent: Double,
        machineMaxPercent: Double,
    ): HeartRange = copy(maxInclinePercent = percent.coerceIn(0.0, machineMaxPercent.coerceAtLeast(0.0)))

    companion object {
        const val MIN_BPM = 80
        const val MAX_BPM = 200
        const val MIN_WIDTH = 5
        const val DEFAULT_LOW = 120
        const val DEFAULT_HIGH = 140
        const val DEFAULT_MAX_INCLINE = 10.0
    }
}
