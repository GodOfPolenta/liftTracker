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

enum class InclineStatus { OFF, HOLDING, RAISING, LOWERING, WAITING_HEART_RATE, WAITING_INCLINE, BELT_STILL }

/** Why the control turned itself off. */
enum class InclineOff { MANUAL_CHANGE, COMMAND_FAILED, LINK_LOST, SESSION_ENDED }

/** What to say after 30 s without heart rate: the control takes back what it added, or has nothing to. */
enum class SilenceWarning { WILL_LOWER, INCLINE_STAYS }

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

    /** A silence was warned about and is not over yet. */
    val silenceWarned: Boolean get() = isOn && silence.warned

    private val heart = HeartHistory()
    private val silence = HeartSilence()
    private var warning: SilenceWarning? = null

    /** The first incline reported after turning on: a silence never lowers below it. */
    private var startIncline: Double? = null
    private var turnedOnMs = 0L
    private var lastChangeMs: Long? = null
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
        silence.start(atMs)
        warning = null
        startIncline = null
        turnedOnMs = atMs
        lastChangeMs = null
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
        warning = null
    }

    /** The warning of a silence, returned once. */
    fun takeWarning(): SilenceWarning? = warning.also { warning = null }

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
        if (startIncline == null) startIncline = incline
        val moving = input.speedMps != null && input.speedMps >= BeltWatcher.MOVING_MPS
        when {
            !moving -> silence.interrupt()
            bpm != null -> silence.heard(input.atMs)
        }
        return when {
            !moving -> hold(InclineStatus.BELT_STILL)
            bpm == null -> quiet(input.atMs, incline)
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
        if (pending) return null
        val lowest = lowest()
        val highest = highest()
        val next = if (highest < lowest) null else next(atMs, incline, lowest, highest)
        if (next == null) {
            status = progress(atMs, incline)
            return null
        }
        return send(atMs, incline, next)
    }

    private fun send(
        atMs: Long,
        incline: Double,
        next: Double,
    ): Double {
        commanded = next
        commandedMs = atMs
        lastChangeMs = atMs
        pending = true
        status = if (next > incline) InclineStatus.RAISING else InclineStatus.LOWERING
        return next
    }

    private fun lowest() = onGrid(max(machine.minPercent, 0.0), increment, ::ceil)

    private fun highest() = onGrid(min(range.maxInclinePercent, machine.maxPercent), increment, ::floor)

    /** A moving belt without heart rate: warn once, then take back what was added, a step at a time. */
    private fun quiet(
        atMs: Long,
        incline: Double?,
    ): Double? {
        hold(InclineStatus.WAITING_HEART_RATE)
        val quietMs = silence.quiet(atMs)
        if (quietMs >= WARN_MS && !silence.warned) {
            silence.warned = true
            warning = if (stepBack(incline) != null) SilenceWarning.WILL_LOWER else SilenceWarning.INCLINE_STAYS
        }
        if (incline == null) return null
        val due = quietMs >= SILENT_STEP_MS && silence.steppedMs.let { it == null || atMs - it >= SILENT_STEP_MS }
        val next = if (due && !pending) stepBack(incline) else null
        if (next != null) {
            silence.steppedMs = atMs
            return send(atMs, incline, next)
        }
        if (silence.steppedMs != null && progress(atMs, incline) == InclineStatus.LOWERING) {
            status = InclineStatus.LOWERING
        }
        return null
    }

    /** One step down towards the starting incline, or null when the control has added nothing. */
    private fun stepBack(incline: Double?): Double? {
        val sent = commanded ?: return null
        val start = startIncline ?: return null
        val highest = highest()
        val lowest = lowest()
        if (step <= 0 || highest < lowest) return null
        val floor = max(min(start, highest), lowest)
        return down(1, incline ?: sent, floor, highest)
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

    /** Never without a trend, and not before the waiting time. */
    private fun mayRaise(atMs: Long): Boolean {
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
        const val WARN_MS = 30_000L
        const val SILENT_STEP_MS = 60_000L
        private const val FAR_ABOVE_BPM = 10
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

/**
 * How long the heart rate has been missing on a moving belt. It is over after 30 s of readings
 * without a break; a still belt restarts the count but does not warn a second time.
 */
private class HeartSilence {
    var warned = false

    /** When the last step down of this silence was sent. */
    var steppedMs: Long? = null

    private var sinceMs: Long? = null
    private var freshMs: Long? = null

    /** Where the next silence counts from, when not from its first quiet second. */
    private var fromMs: Long? = null

    fun start(atMs: Long) {
        end()
        fromMs = atMs
    }

    /** The belt is still. */
    fun interrupt() {
        sinceMs = null
        freshMs = null
        fromMs = null
        steppedMs = null
    }

    fun heard(atMs: Long) {
        fromMs = null
        if (sinceMs == null && !warned) return
        val first = freshMs ?: atMs
        freshMs = first
        if (atMs - first >= OVER_MS) end()
    }

    /** How long the silence has lasted. */
    fun quiet(atMs: Long): Long {
        freshMs = null
        val since = sinceMs ?: fromMs ?: atMs
        sinceMs = since
        return atMs - since
    }

    private fun end() {
        interrupt()
        warned = false
    }

    private companion object {
        const val OVER_MS = 30_000L
    }
}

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
