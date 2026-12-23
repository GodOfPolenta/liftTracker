// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.push

import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

private const val MIN_REPS = 3
private const val SMOOTH_SAMPLES = 3
private const val MAX_ACCELERATION = 5.0
private const val BASELINE_SAMPLES = 101
private const val MIN_STROKE_M = 0.15
private const val MIN_PEAK_MPS = 0.18
private const val EDGE = 0.1
private const val MAX_START_GAP_S = 14
private const val POSTURE_SAMPLES = 9
private const val POSTURE_PASSES = 3
private const val POSTURE_OFFSET = 5
private const val TEMPO_WEIGHT = 0.5
private const val AGE_WEIGHT = 0.003
private const val SHORT_STROKE_M = 0.25
private const val SHORT_WEIGHT = 0.5
private const val POSTURE_WEIGHT = 0.25
private const val MAX_COST = 0.6

/** The run of [reps] rises that looks most like a set; [rows] holds one array per axis. */
internal fun choose(
    rows: Array<DoubleArray>,
    reps: Int,
): List<Rise> {
    if (reps < MIN_REPS || rows[0].size < BASELINE_SAMPLES) return emptyList()
    val found = rises(verticalSpeed(rows))
    val posture =
        Array(rows.size) { axis ->
            (1..POSTURE_PASSES).fold(rows[axis]) { line, _ -> movingAverage(line, POSTURE_SAMPLES) }
        }
    var best = emptyList<Rise>()
    var bestCost = MAX_COST
    for (i in 0..found.size - reps) {
        val chosen = found.subList(i, i + reps)
        val c = cost(chosen, posture)
        if (c < bestCost) {
            best = chosen
            bestCost = c
        }
    }
    return best
}

/** The length of the acceleration minus gravity, whatever the wrist's posture, integrated without drift. */
private fun verticalSpeed(rows: Array<DoubleArray>): DoubleArray {
    val (x, y, z) = rows
    val size =
        movingAverage(DoubleArray(x.size) { sqrt(x[it] * x[it] + y[it] * y[it] + z[it] * z[it]) }, SMOOTH_SAMPLES)
    val gravity = median(size)
    val speed = DoubleArray(size.size)
    var v = 0.0
    for (i in size.indices) {
        v += min(max(size[i] - gravity, -MAX_ACCELERATION), MAX_ACCELERATION) / RATE_HZ
        speed[i] = v
    }
    val base = movingAverage(movingAverage(speed, BASELINE_SAMPLES), BASELINE_SAMPLES)
    return DoubleArray(speed.size) { speed[it] - base[it] }
}

/** Stretches of upward speed, without their slow ends, that are long and fast enough. */
private fun rises(speed: DoubleArray): List<Rise> {
    val out = mutableListOf<Rise>()
    var i = 0
    while (i < speed.size) {
        var end = i
        while (end < speed.size && speed[end] > 0) end++
        if (end > i) rise(speed, i, end)?.let(out::add)
        i = max(end, i + 1)
    }
    return out
}

/** The rise within the positive stretch from [from] to before [to], or null when too small. */
private fun rise(
    speed: DoubleArray,
    from: Int,
    to: Int,
): Rise? {
    var top = from
    for (k in from + 1 until to) if (speed[k] > speed[top]) top = k
    val edge = EDGE * speed[top]
    var a = top
    var b = top + 1
    while (a > from && speed[a - 1] > edge) a--
    while (b < to && speed[b] > edge) b++
    var total = 0.0
    for (k in a until b) total += speed[k]
    val stroke = total / RATE_HZ
    return if (stroke > MIN_STROKE_M && speed[top] > MIN_PEAK_MPS) Rise(a, b, stroke) else null
}

/** How little these look like the reps of one set; infinite when two are too far apart. */
private fun cost(
    chosen: List<Rise>,
    posture: Array<DoubleArray>,
): Double {
    val rows = posture[0].size
    val gaps = DoubleArray(chosen.size - 1) { (chosen[it + 1].start - chosen[it].start).toDouble() / RATE_HZ }
    if (gaps.max() > MAX_START_GAP_S) return Double.POSITIVE_INFINITY
    val strokes = DoubleArray(chosen.size) { chosen[it].stroke }
    val stroke = strokes.average()
    val starts = spread(posture, IntArray(chosen.size) { max(0, chosen[it].start - POSTURE_OFFSET) })
    val ends = spread(posture, IntArray(chosen.size) { min(rows - 1, chosen[it].end + POSTURE_OFFSET) })
    return deviation(strokes) / stroke +
        TEMPO_WEIGHT * deviation(gaps) / gaps.average() +
        AGE_WEIGHT * (rows - chosen.last().end) / RATE_HZ +
        SHORT_WEIGHT * max(0.0, SHORT_STROKE_M - stroke) / SHORT_STROKE_M +
        POSTURE_WEIGHT * (starts + ends) / 2
}

/** Mean distance of the wrist's posture at these rows from their median posture, in m/s². */
private fun spread(
    posture: Array<DoubleArray>,
    at: IntArray,
): Double {
    val middle = DoubleArray(posture.size) { axis -> median(DoubleArray(at.size) { posture[axis][at[it]] }) }
    return at
        .map { i -> sqrt(posture.indices.sumOf { (posture[it][i] - middle[it]).let { d -> d * d } }) }
        .average()
}

/** Centred; the first and last value are repeated beyond the ends. */
private fun movingAverage(
    values: DoubleArray,
    width: Int,
): DoubleArray {
    val half = width / 2

    fun padded(i: Int) = values[(i - half).coerceIn(0, values.lastIndex)]

    var total = 0.0
    for (i in 0 until width) total += padded(i)
    val out = DoubleArray(values.size)
    out[0] = total / width
    for (i in width until values.size + 2 * half) {
        total += padded(i) - padded(i - width)
        out[i - width + 1] = total / width
    }
    return out
}

private fun median(values: DoubleArray): Double {
    val sorted = values.sortedArray()
    val middle = sorted.size / 2
    return if (sorted.size % 2 == 1) sorted[middle] else (sorted[middle - 1] + sorted[middle]) / 2
}

/** Standard deviation of the whole population. */
private fun deviation(values: DoubleArray): Double {
    val mean = values.average()
    return sqrt(values.sumOf { (it - mean) * (it - mean) } / values.size)
}
