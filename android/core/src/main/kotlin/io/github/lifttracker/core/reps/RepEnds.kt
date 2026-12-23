// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.reps

import kotlin.math.abs
import kotlin.math.sqrt

/** The last two steps of `docs/rep-counting.md`: the ends of each chain and the vote. */
internal object RepEnds {
    private const val HALF_POINTS = 8
    private const val DROP_DISTANCE = 2.0
    private const val ADD_DISTANCE = 1.4
    private const val ADD_SPAN = 0.9
    private const val ADD_SWING = 0.5
    private const val ADD_MIN_SAMPLES = 3
    private const val EDGE = 0.1
    private const val VOTE_OVERLAP = 0.5
    private const val SCALE_FLOOR = 1e-12

    class Bout(
        val score: Double,
        /** Where the half movements start, and the end of the last one. */
        val cuts: IntArray,
    ) {
        val halves get() = cuts.size - 1
        val start get() = cuts.first()
        val end get() = cuts.last()
    }

    private class Half(
        val start: Int,
        val end: Int,
        val down: Boolean,
    )

    /** Index of the first lowest value in `start..end`, both included. */
    private fun lowest(
        line: DoubleArray,
        start: Int,
        end: Int,
    ): Int {
        var at = start
        for (i in start + 1..end) if (line[i] < line[at]) at = i
        return at
    }

    /** Walking from [start] towards [end]: where the line first gets within [margin] of its extreme there. */
    private fun edge(
        line: DoubleArray,
        start: Int,
        end: Int,
        bottom: Boolean,
        margin: Double,
    ): Int {
        val sign = if (bottom) 1.0 else -1.0
        val path = if (end >= start) start..end else start downTo end
        var least = line[start] * sign
        for (i in path) least = minOf(least, line[i] * sign)
        val limit = least + margin
        return path.first { line[it] * sign <= limit }
    }

    /** The median half movement down and up of a chain, and how far a half is from it. */
    private class Typical(
        private val features: DoubleArray,
        halves: List<Half>,
    ) {
        private val down = median(halves.filter { it.down })
        private val up = median(halves.filter { !it.down })
        private val scale: Double

        init {
            val both = down + up
            RepMath.centre(both, 0, both.size)
            scale = RepMath.energy(both, 0, both.size)
        }

        private fun points(h: Half): DoubleArray {
            val out = DoubleArray(HALF_POINTS * RepAnalysis.AXES)
            RepMath.resample(features, h.start, (h.end - h.start).toDouble() / (HALF_POINTS - 1), HALF_POINTS, out, 0)
            return out
        }

        private fun median(halves: List<Half>): DoubleArray {
            val all = halves.map { points(it) }
            return DoubleArray(
                HALF_POINTS * RepAnalysis.AXES,
            ) { v -> RepMath.median(DoubleArray(all.size) { all[it][v] }) }
        }

        fun distance(h: Half): Double {
            val typical = if (h.down) down else up
            // Mean over the points of each: half as many here as in `scale`.
            return sqrt(2 * RepMath.distance2(points(h), 0, typical, 0, typical.size) / (scale + SCALE_FLOOR))
        }
    }

    /** Cuts the chain into half movements, drops foreign ones at the ends, adds the missing ones. */
    fun settle(
        features: DoubleArray,
        line: DoubleArray,
        peaks: IntArray,
        score: Double,
    ): Bout {
        val halves = ArrayList<Half>(2 * peaks.size)
        for (p in 1 until peaks.size) {
            val v = lowest(line, peaks[p - 1], peaks[p])
            halves.add(Half(peaks[p - 1], v, true))
            halves.add(Half(v, peaks[p], false))
        }
        val typical = Typical(features, halves)
        val bottoms = halves.filter { it.down }
        val swing =
            RepMath.median(DoubleArray(peaks.size) { line[peaks[it]] }) -
                RepMath.median(DoubleArray(bottoms.size) { line[bottoms[it].end] })
        val lengths = DoubleArray(peaks.size - 1) { (peaks[it + 1] - peaks[it]).toDouble() }
        val reach = (RepMath.median(lengths) * ADD_SPAN).toInt()
        while (halves.size > 2 && typical.distance(halves.first()) > DROP_DISTANCE) halves.removeAt(0)
        while (halves.size > 2 && typical.distance(halves.last()) > DROP_DISTANCE) halves.removeAt(halves.lastIndex)

        fun fits(h: Half): Boolean {
            val enough = abs(line[h.start] - line[h.end]) >= ADD_SWING * swing
            return enough && h.end - h.start >= ADD_MIN_SAMPLES && typical.distance(h) < ADD_DISTANCE
        }

        val margin = EDGE * swing
        val first = halves.first()
        val earlier = edge(line, first.start, maxOf(0, first.start - reach), first.down, margin)
        val before = Half(earlier, first.start, !first.down)
        if (fits(before)) halves.add(0, before)
        val last = halves.last()
        val later = edge(line, last.end, minOf(line.size - 1, last.end + reach), !last.down, margin)
        val after = Half(last.end, later, !last.down)
        if (fits(after)) halves.add(after)
        val cuts = IntArray(halves.size + 1) { if (it < halves.size) halves[it].start else halves.last().end }
        return Bout(score, cuts)
    }

    /** Each axis votes with its score; half a rep too many votes for both numbers. */
    fun vote(bouts: List<Bout>): Int {
        val best = bouts[0]
        val votes = HashMap<Int, Double>()

        fun cast(
            reps: Int,
            weight: Double,
        ) {
            votes[reps] = (votes[reps] ?: 0.0) + weight
        }

        for (b in bouts) {
            val overlap = minOf(b.end, best.end) - maxOf(b.start, best.start)
            if (overlap <= VOTE_OVERLAP * (best.end - best.start)) continue
            val weight = b.score / best.score
            val reps = b.halves / 2
            if (b.halves % 2 == 0) {
                cast(reps, weight)
            } else {
                cast(reps, weight / 2)
                cast(reps + 1, weight / 2)
            }
        }
        return votes.entries.maxWith(compareBy<Map.Entry<Int, Double>> { it.value }.thenBy { it.key }).key
    }
}
