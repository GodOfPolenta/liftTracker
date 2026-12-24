// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.cardio

import io.github.lifttracker.core.ftms.InclinationRange
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.roundToLong

enum class InclineStatus {
    OFF,
    HOLDING,
    RAISING,
    LOWERING,
    WAITING_HEART_RATE,
    WAITING_INCLINE,
    BELT_STILL,

    /** Not raising: the heart rate reading fell all at once. */
    HEART_RATE_FELL,

    /** Not raising: the heart rate is far below the range. */
    HEART_RATE_TOO_LOW,
}

/** Why the control turned itself off. */
enum class InclineOff { MANUAL_CHANGE, COMMAND_FAILED, LINK_LOST, SESSION_ENDED }

/** One decision's worth of data; each value is null unless it is fresh. */
data class InclineInput(
    val atMs: Long,
    val bpm: Int?,
    val speedMps: Double?,
    val inclinePercent: Double?,
)

/**
 * Holds a heart rate range with the incline (docs/treadmill.md, "Holding a heart rate range").
 * It only says which incline to set; it never deals with the speed. Fed once per second,
 * every command answered with [commandResult]. In any doubt it asks for nothing.
 */
@Suppress("TooManyFunctions")
class InclineControl(
    private val machine: InclinationRange,
    var range: HeartRange,
) {
    var isOn = false
        private set
    var status = InclineStatus.OFF
        private set
    var offReason: InclineOff? = null
        private set

    private val heart = HeartHistory()
    private val doubt = HeartDoubt()
    private var turnedOnMs = 0L
    private var lastChangeMs: Long? = null

    /** Since when the mean is below the range, without a break. */
    private var belowMs: Long? = null
    private var commanded: Double? = null
    private var commandedMs = 0L

    /** The incline found once settled after turning on, until the first command. */
    private var found: Double? = null
    private var pending = false
    private var held = false

    private val increment = machine.incrementPercent

    /** 1 %, rounded to a multiple of the machine's increment. */
    private val step = if (increment > 0) max(1, (1.0 / increment).roundToInt()) * increment else 0.0

    fun turnOn(atMs: Long) {
        isOn = true
        status = InclineStatus.HOLDING
        offReason = null
        heart.clear()
        doubt.clear()
        turnedOnMs = atMs
        lastChangeMs = null
        belowMs = null
        commanded = null
        found = null
        pending = false
        held = false
    }

    /** Sends nothing: the incline stays where it is. */
    fun turnOff(reason: InclineOff? = null) {
        if (!isOn) return
        isOn = false
        status = InclineStatus.OFF
        offReason = reason
        pending = false
    }

    fun commandResult(accepted: Boolean) {
        if (!isOn) return
        pending = false
        if (!accepted) turnOff(InclineOff.COMMAND_FAILED)
    }

    /** The incline to set now, or null. */
    fun tick(input: InclineInput): Double? {
        if (!isOn) return null
        if (changedByHand(input)) {
            turnOff(InclineOff.MANUAL_CHANGE)
            return null
        }
        val bpm = input.bpm
        val incline = input.inclinePercent
        val still = input.speedMps == null || input.speedMps < BeltWatcher.MOVING_MPS
        if (still) doubt.clear() else doubt.feed(input)
        return when {
            still -> hold(InclineStatus.BELT_STILL)
            bpm == null -> hold(InclineStatus.WAITING_HEART_RATE)
            incline == null || step <= 0 -> hold(InclineStatus.WAITING_INCLINE)
            else -> decide(input.atMs, bpm, incline)
        }
    }

    private fun changedByHand(input: InclineInput): Boolean {
        val reported = input.inclinePercent ?: return false
        val since = if (commanded == null) turnedOnMs else commandedMs
        if (input.atMs - since < SETTLE_MS) return false
        val target = commanded ?: found ?: reported.also { found = it }
        return abs(reported - target) > max(MIN_TOLERANCE, step / 2) + EPSILON
    }

    private fun hold(why: InclineStatus): Double? {
        status = why
        held = true
        belowMs = null
        heart.clear()
        return null
    }

    private fun decide(
        atMs: Long,
        bpm: Int,
        incline: Double,
    ): Double? {
        if (held) {
            // The waiting times start again.
            held = false
            lastChangeMs = atMs
        }
        heart.add(atMs, bpm)
        val below = heart.mean(atMs).let { it != null && it < range.lowBpm }
        belowMs = if (below) belowMs ?: atMs else null
        if (pending) return null
        val lowest = onGrid(max(machine.minPercent, 0.0), increment, ::ceil)
        val highest = onGrid(min(range.maxInclinePercent, machine.maxPercent), increment, ::floor)
        val next = if (highest < lowest) null else next(atMs, incline, lowest, highest)
        if (next == null) {
            status = doubted(atMs) ?: progress(atMs, incline)
            return null
        }
        commanded = next
        commandedMs = atMs
        lastChangeMs = atMs
        pending = true
        status = if (next > incline) InclineStatus.RAISING else InclineStatus.LOWERING
        return next
    }

    /** The rule table. */
    private fun next(
        atMs: Long,
        incline: Double,
        lowest: Double,
        highest: Double,
    ): Double? {
        // When the last value sent was already allowed, an incline above comes from the console or from
        // a motor still on its way: nothing is sent, and the check of the settle time decides.
        val above = incline > highest + EPSILON
        if (above && commanded.let { it == null || it > highest + EPSILON }) return highest
        val now = heart.mean(atMs) ?: return null
        return when {
            now > range.highBpm -> lower(atMs, now, incline, lowest, highest)
            now < range.lowBpm && mayRaise(atMs) -> up(incline, lowest, highest)
            else -> null
        }
    }

    /** Why the reading does not allow raising although it is below the range, or null. */
    private fun doubted(atMs: Long): InclineStatus? {
        val now = heart.mean(atMs) ?: return null
        return when {
            now >= range.lowBpm -> null
            doubt.fell -> InclineStatus.HEART_RATE_FELL
            now < range.lowBpm - FAR_BELOW_BPM -> InclineStatus.HEART_RATE_TOO_LOW
            else -> null
        }
    }

    private fun lower(
        atMs: Long,
        now: Double,
        incline: Double,
        lowest: Double,
        highest: Double,
    ): Double? {
        val since = lastChangeMs
        val trend = heart.trend(atMs)

        fun passed(ms: Long) = since == null || atMs - since >= ms
        return when {
            now > range.highBpm + FAR_ABOVE_BPM && passed(FAST_DOWN_MS) -> down(2, incline, lowest, highest)
            (trend == null || trend > -TREND_BPM) && passed(DOWN_MS) -> down(1, incline, lowest, highest)
            else -> null
        }
    }

    /** Never in doubt or without a trend, and not before the waiting time. */
    private fun mayRaise(atMs: Long): Boolean {
        if (doubt.easing(atMs) || doubted(atMs) != null) return false
        // By then the mean holds only new readings: a sudden fall has shown itself.
        if (belowMs.let { it == null || atMs - it < BELOW_MS }) return false
        val trend = heart.trend(atMs) ?: return false
        return trend < TREND_BPM && atMs - (lastChangeMs ?: turnedOnMs) >= UP_MS
    }

    /** Never a value above where the incline is or was last sent. */
    private fun down(
        steps: Int,
        incline: Double,
        lowest: Double,
        highest: Double,
    ): Double? {
        val base = min(incline, commanded ?: incline)
        val target = max(min(onGrid(base - steps * step, increment, ::nearest), highest), lowest)
        return target.takeIf { it < base - EPSILON }
    }

    private fun up(
        incline: Double,
        lowest: Double,
        highest: Double,
    ): Double? {
        val target = min(onGrid(incline + step, increment, ::nearest), highest)
        return target.takeIf { it > incline + EPSILON && it >= lowest }
    }

    private fun progress(
        atMs: Long,
        incline: Double,
    ): InclineStatus {
        val target = commanded ?: return InclineStatus.HOLDING
        return when {
            atMs - commandedMs >= SETTLE_MS || abs(target - incline) < EPSILON -> InclineStatus.HOLDING
            target > incline -> InclineStatus.RAISING
            else -> InclineStatus.LOWERING
        }
    }

    companion object {
        const val SETTLE_MS = 20_000L
        const val FAST_DOWN_MS = 20_000L
        const val DOWN_MS = 30_000L
        const val UP_MS = 60_000L
        const val BELOW_MS = 15_000L
        private const val FAR_ABOVE_BPM = 10
        private const val FAR_BELOW_BPM = 30
        private const val TREND_BPM = 2.0
        private const val MIN_TOLERANCE = 0.5
        private const val EPSILON = 1e-6
    }
}

private fun nearest(x: Double) = x.roundToLong().toDouble()

/** [percent] as a multiple of [increment], with one or two decimals. */
private fun onGrid(
    percent: Double,
    increment: Double,
    rounding: (Double) -> Double,
): Double {
    // Without this margin 10.0 / 0.1 could round the wrong way.
    val units = percent / increment
    val whole = if (abs(units - nearest(units)) < GRID_MARGIN) nearest(units) else rounding(units)
    return (whole * increment * HUNDREDTHS).roundToLong() / HUNDREDTHS
}

private const val GRID_MARGIN = 1e-6
private const val HUNDREDTHS = 100.0

/** The mean of the last 15 s of readings, and how it compares to the same 30 s before. */
private class HeartHistory {
    private val samples = ArrayDeque<Pair<Long, Int>>()
    private var startedMs: Long? = null

    fun clear() {
        samples.clear()
        startedMs = null
    }

    fun add(
        atMs: Long,
        bpm: Int,
    ) {
        if (startedMs == null) startedMs = atMs
        samples.addLast(atMs to bpm)
        while (samples.first().first <= atMs - EARLIER_MS - WINDOW_MS) samples.removeFirst()
    }

    fun mean(untilMs: Long): Double? {
        val window = samples.filter { it.first > untilMs - WINDOW_MS && it.first <= untilMs }
        return if (window.isEmpty()) null else window.sumOf { it.second }.toDouble() / window.size
    }

    /** Null without 30 s of history. */
    fun trend(atMs: Long): Double? {
        startedMs?.takeIf { atMs - it >= EARLIER_MS } ?: return null
        val now = mean(atMs) ?: return null
        val before = mean(atMs - EARLIER_MS) ?: return null
        return now - before
    }

    private companion object {
        const val WINDOW_MS = 15_000L
        const val EARLIER_MS = 30_000L
    }
}
