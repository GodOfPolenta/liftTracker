// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.reps

import kotlin.math.floor

/**
 * Reps of the last set found; times are those of the samples, in seconds. [known]: found with a learned
 * movement. [shape]: the rep of this set, when it is long enough to learn from.
 */
data class RepCount(
    val reps: Int,
    val startS: Double,
    val endS: Double,
    val score: Double,
    val known: Boolean = false,
    val shape: RepShape? = null,
)

/** Counts the reps of a set from an IMU on the wrist (`docs/rep-counting.md`). Not thread-safe. */
class RepCounter {
    // Ring of the last rows, AXES values each; `head` is the oldest row.
    private val ring = DoubleArray(CAPACITY * AXES)
    private var head = 0
    private var size = 0
    private var lastBin = 0L
    private var bin = 0L
    private var binOpen = false
    private val sum = DoubleArray(AXES)
    private var n = 0

    fun clear() {
        head = 0
        size = 0
        binOpen = false
        n = 0
    }

    /** [sample]: acceleration with gravity in m/s², then angular velocity in rad/s (6 values, copied). */
    fun add(
        tS: Double,
        sample: DoubleArray,
    ) {
        val index = floor(tS * RepAnalysis.RATE_HZ).toLong()
        if (binOpen && index < bin) return
        if (binOpen && index > bin) closeBin()
        if (!binOpen || bin != index) {
            bin = index
            binOpen = true
            sum.fill(0.0)
            n = 0
        }
        for (k in 0 until AXES) sum[k] += sample[k]
        n++
    }

    private fun closeBin() {
        val row = DoubleArray(AXES) { sum[it] / n }
        if (size > 0) {
            val gap = bin - lastBin
            if (gap > RepAnalysis.MAX_GAP_S * RepAnalysis.RATE_HZ) {
                head = 0
                size = 0
            } else {
                val last = (head + size - 1) % CAPACITY * AXES
                val before = ring.copyOfRange(last, last + AXES)
                val steps = gap.toInt()
                for (i in 1 until steps) {
                    append(DoubleArray(AXES) { before[it] + (row[it] - before[it]) * i / steps })
                }
            }
        }
        append(row)
        lastBin = bin
    }

    private fun append(row: DoubleArray) {
        row.copyInto(ring, (head + size) % CAPACITY * AXES)
        if (size < CAPACITY) size++ else head = (head + 1) % CAPACITY
    }

    /** The set that ended last, or null when nothing looks like one. [shapes]: those learned for the exercise. */
    fun count(shapes: List<RepShape> = emptyList()): RepCount? {
        val rows = DoubleArray(size * AXES)
        val tail = minOf(size, CAPACITY - head)
        ring.copyInto(rows, 0, head * AXES, (head + tail) * AXES)
        ring.copyInto(rows, tail * AXES, 0, (size - tail) * AXES)
        val found = RepAnalysis.countRows(rows, shapes) ?: return null
        val first = lastBin - size + 1
        val rate = RepAnalysis.RATE_HZ.toDouble()
        return RepCount(
            reps = found.reps,
            startS = (first + found.start) / rate,
            endS = (first + found.end) / rate,
            score = found.score,
            known = found.known,
            shape = found.shape,
        )
    }

    private companion object {
        const val AXES = RepAnalysis.AXES
        const val CAPACITY = RepAnalysis.MAX_BUFFER_S * RepAnalysis.RATE_HZ
    }
}
