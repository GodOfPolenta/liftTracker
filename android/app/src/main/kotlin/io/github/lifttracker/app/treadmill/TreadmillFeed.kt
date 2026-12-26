// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.BeltWatcher
import io.github.lifttracker.core.cardio.MachineReading
import io.github.lifttracker.core.ftms.MachineData
import io.github.lifttracker.core.heartrate.FreshHeartRate

private const val FRESH_MS = 5_000L
private const val KEPT_MS = 10_000L
private const val MOVING_CADENCE = 1.0
private const val MOVING_POWER_W = 5
private const val MOVING = 1.0
private const val STILL = 0.0

/** The latest values of the machine with their age, and its last few notifications. */
class TreadmillFeed {
    private var speed: Pair<Long, Double>? = null
    private var incline: Pair<Long, Double>? = null
    private var cadence: Pair<Long, Double>? = null
    private var power: Pair<Long, Int>? = null
    private val heart = FreshHeartRate()
    private val recent = ArrayDeque<Pair<Long, MachineData>>()

    fun clear() {
        speed = null
        incline = null
        cadence = null
        power = null
        heart.clear()
        recent.clear()
    }

    fun add(
        atMs: Long,
        data: MachineData,
    ) {
        val reading = MachineReading.of(atMs, data)
        reading.speedMps?.let { speed = atMs to it }
        reading.inclinePercent?.let { incline = atMs to it }
        reading.cadencePerMin?.let { cadence = atMs to it }
        reading.powerW?.let { power = atMs to it }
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

    /**
     * Whether the person moves on a machine other than a treadmill, as a speed for [BeltWatcher]:
     * 1 moving, 0 still, null unknown. A machine last seen still stays still.
     */
    fun motion(nowMs: Long): Double? {
        // For each value the machine has sent: when, and whether it says that the person moves.
        val seen =
            listOfNotNull(
                speed?.let { (atMs, value) -> atMs to (value >= BeltWatcher.MOVING_MPS) },
                cadence?.let { (atMs, value) -> atMs to (value >= MOVING_CADENCE) },
                power?.let { (atMs, value) -> atMs to (value >= MOVING_POWER_W) },
            )
        val fresh = seen.filter { (atMs, _) -> nowMs - atMs <= FRESH_MS }
        return when {
            fresh.any { it.second } -> MOVING
            fresh.isNotEmpty() -> STILL
            seen.isNotEmpty() && seen.none { it.second } -> STILL
            else -> null
        }
    }

    fun incline(nowMs: Long): Double? = incline?.let { (atMs, value) -> value.takeIf { nowMs - atMs <= FRESH_MS } }

    fun heartRate(nowMs: Long): Int? = heart.get(nowMs)

    fun since(atMs: Long): List<Pair<Long, MachineData>> = recent.filter { it.first >= atMs }
}
