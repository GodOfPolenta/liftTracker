// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.push

import kotlin.math.floor

/** One way up; [startS] is on the clock of the samples. */
data class Push(
    val startS: Double,
    val durationS: Double,
    val strokeM: Double,
)

/** A stretch of upward speed, in rows; [end] is the first row after it. */
internal class Rise(
    val start: Int,
    val end: Int,
    val stroke: Double,
)

internal const val RATE_HZ = 25

private const val MAX_BUFFER_S = 180
private const val MAX_ROWS = MAX_BUFFER_S * RATE_HZ
private const val MAX_GAP_S = 0.5
private const val AXES = 3

/**
 * Speed of the pushes of a barbell set from the wrist (`docs/push-speed.md`), the same as `push_speed.py`.
 * Takes acceleration samples one at a time, in time order, and keeps the last 180 seconds. Not thread-safe.
 */
class PushMeter {
    /** Ring of rows, one array per axis. */
    private val ring = Array(AXES) { DoubleArray(MAX_ROWS) }
    private var head = 0
    private var size = 0
    private var lastBin = 0L
    private var bin = 0L
    private val sum = DoubleArray(AXES)

    /** Samples in [bin]; 0 before the first one. */
    private var n = 0

    fun clear() {
        head = 0
        size = 0
        n = 0
    }

    /** Acceleration with gravity, in m/s², on the watch's axes. */
    fun add(
        tS: Double,
        x: Double,
        y: Double,
        z: Double,
    ) {
        val index = floor(tS * RATE_HZ).toLong()
        if (n > 0 && index < bin) return
        if (n == 0 || index != bin) {
            closeBin()
            bin = index
            sum.fill(0.0)
            n = 0
        }
        sum[0] += x
        sum[1] += y
        sum[2] += z
        n++
    }

    /** The pushes of the set of [reps] just done, first to last; empty when they are not clear. */
    fun pushes(reps: Int): List<Push> {
        val rows = Array(AXES) { axis -> DoubleArray(size) { ring[axis][(head + it) % MAX_ROWS] } }
        val first = lastBin - size + 1
        return choose(rows, reps).map {
            Push((first + it.start).toDouble() / RATE_HZ, (it.end - it.start).toDouble() / RATE_HZ, it.stroke)
        }
    }

    private fun closeBin() {
        if (n == 0) return
        val x = sum[0] / n
        val y = sum[1] / n
        val z = sum[2] / n
        if (size > 0) {
            val gap = bin - lastBin
            if (gap > MAX_GAP_S * RATE_HZ) clearRows() else fill(gap.toInt(), x, y, z)
        }
        append(x, y, z)
        lastBin = bin
    }

    /** The empty bins before the one of [x], [y], [z], by linear interpolation. */
    private fun fill(
        gap: Int,
        x: Double,
        y: Double,
        z: Double,
    ) {
        val last = (head + size - 1) % MAX_ROWS
        val a = ring[0][last]
        val b = ring[1][last]
        val c = ring[2][last]
        for (i in 1 until gap) {
            append(a + (x - a) * i / gap, b + (y - b) * i / gap, c + (z - c) * i / gap)
        }
    }

    private fun clearRows() {
        head = 0
        size = 0
    }

    private fun append(
        x: Double,
        y: Double,
        z: Double,
    ) {
        val at = (head + size) % MAX_ROWS
        ring[0][at] = x
        ring[1][at] = y
        ring[2][at] = z
        if (size < MAX_ROWS) size++ else head = (head + 1) % MAX_ROWS
    }
}
