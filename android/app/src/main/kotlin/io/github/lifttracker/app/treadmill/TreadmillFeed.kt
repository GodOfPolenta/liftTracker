// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.BeltWatcher
import io.github.lifttracker.core.cardio.TreadmillReading
import io.github.lifttracker.core.ftms.TreadmillData
import io.github.lifttracker.core.heartrate.FreshHeartRate

private const val FRESH_MS = 5_000L
private const val KEPT_MS = 10_000L

/** The latest values of the machine with their age, and its last few notifications. */
class TreadmillFeed {
    private var speed: Pair<Long, Double>? = null
    private var incline: Pair<Long, Double>? = null
    private val heart = FreshHeartRate()
    private val recent = ArrayDeque<Pair<Long, TreadmillData>>()

    fun clear() {
        speed = null
        incline = null
        heart.clear()
        recent.clear()
    }

    fun add(
        atMs: Long,
        data: TreadmillData,
    ) {
        val reading = TreadmillReading.of(atMs, data)
        reading.speedMps?.let { speed = atMs to it }
        reading.inclinePercent?.let { incline = atMs to it }
        // Null for a field the machine left out here; 0 and "not available" end the reading.
        if (data.heartRateBpm != null) heart.set(reading.heartRateBpm, atMs)
        recent.addLast(atMs to data)
        while (recent.first().first < atMs - KEPT_MS) recent.removeFirst()
    }

    /**
     * Null when not known. A belt last reported still stays still; a moving one that is no
     * longer reported is unknown.
     */
    fun speed(nowMs: Long): Double? =
        speed?.let { (atMs, value) -> value.takeIf { nowMs - atMs <= FRESH_MS || value < BeltWatcher.MOVING_MPS } }

    /** The speed of the last few seconds only, also of a still belt. */
    fun freshSpeed(nowMs: Long): Double? = speed?.let { (atMs, value) -> value.takeIf { nowMs - atMs <= FRESH_MS } }

    fun incline(nowMs: Long): Double? = incline?.let { (atMs, value) -> value.takeIf { nowMs - atMs <= FRESH_MS } }

    fun heartRate(nowMs: Long): Int? = heart.get(nowMs)

    fun since(atMs: Long): List<Pair<Long, TreadmillData>> = recent.filter { it.first >= atMs }
}
