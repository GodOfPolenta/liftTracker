// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.reps

import kotlin.math.abs
import kotlin.math.ln
import kotlin.math.sqrt

/**
 * The movement of one rep, learned from a set (`docs/rep-counting.md`, "Learned movements"): [points] holds
 * [POINTS] rows of six features, spread over [samples] samples.
 */
class RepShape(
    val points: DoubleArray,
    val samples: Double,
) {
    companion object {
        const val POINTS = 16
        const val VALUES = POINTS * RepAnalysis.AXES
    }
}

/** Learns shapes and finds them again, in the order of the Python reference (`rep_counter.py`). */
internal object RepShapes {
    private const val WINDOW_S = 60
    private const val STEP = 2

    /** How much longer or shorter than learned a rep may be. */
    @Suppress("MagicNumber")
    private val STRETCH = doubleArrayOf(0.5, 0.6, 0.72, 0.85, 1.0, 1.18, 1.4, 1.7, 2.0)
    private const val MIN_SAMPLES = 8
    private const val DISTANCE = 0.75
    private const val POSTURE_WEIGHT = 0.25
    private const val FLOOR = 1.0
    private const val TEMPO_WEIGHT = 0.3
    private const val PAUSE_S = 4
    private const val SCORE = 0.5

    /** The median rep; angular velocity as if every rep had the median length. */
    fun learn(
        features: DoubleArray,
        cuts: IntArray,
    ): RepShape {
        val ends = IntArray(cuts.size / 2 + 1) { cuts[2 * it] }
        val lengths = DoubleArray(ends.size - 1) { (ends[it + 1] - ends[it]).toDouble() }
        val samples = RepMath.median(lengths)
        val reps =
            lengths.mapIndexed { i, length ->
                val rep = DoubleArray(RepShape.VALUES)
                RepMath.resample(features, ends[i], length / (RepShape.POINTS - 1), RepShape.POINTS, rep, 0)
                for (v in rep.indices) if (turns(v)) rep[v] *= length / samples
                rep
            }
        val points = DoubleArray(RepShape.VALUES) { v -> RepMath.median(DoubleArray(reps.size) { reps[it][v] }) }
        return RepShape(points, samples)
    }

    /** Whether this value of a row is an angular velocity. */
    private fun turns(value: Int) = value % RepAnalysis.AXES >= RepAnalysis.ACC_AXES

    /** The chain of movements that look like one of [shapes], with the best shape. */
    fun match(
        features: DoubleArray,
        shapes: List<RepShape>,
    ): RepAnalysis.Found? {
        val rows = features.size / RepAnalysis.AXES
        val skipped = maxOf(0, rows - WINDOW_S * RepAnalysis.RATE_HZ)
        var best: RepAnalysis.Found? = null
        for (shape in shapes) {
            val found = Search(features, skipped, rows - skipped, shape).best() ?: continue
            if (best == null || found.score > best.score) best = found
        }
        return best
    }

    /** Looks for [shape] in the [n] rows from [skipped]. */
    private class Search(
        private val features: DoubleArray,
        private val skipped: Int,
        private val n: Int,
        private val shape: RepShape,
    ) {
        private val power: Double

        // Per row: the best chain of reps that ends there, its reps and where it starts.
        private val score = DoubleArray(n)
        private val reps = IntArray(n)
        private val first = IntArray(n)
        private var best = -1

        init {
            val centred = shape.points.copyOf()
            RepMath.centre(centred, 0, centred.size)
            power = RepMath.energy(centred, 0, centred.size) / RepShape.POINTS + FLOOR
        }

        fun best(): RepAnalysis.Found? {
            for (start in 0 until n step STEP) {
                val before = chainBefore(start)
                for (stretch in STRETCH) tryRep(start, stretch, before)
            }
            if (best < 0) return null
            return RepAnalysis.Found(
                reps = reps[best],
                start = skipped + first[best],
                end = skipped + best,
                score = SCORE * score[best],
                known = true,
            )
        }

        /** The end of the best chain that a rep from [start] can go on with, or -1. */
        private fun chainBefore(start: Int): Int {
            var before = -1
            for (i in maxOf(0, start - PAUSE_S * RepAnalysis.RATE_HZ)..start) {
                if (score[i] > (if (before >= 0) score[before] else 0.0)) before = i
            }
            return before
        }

        private fun tryRep(
            start: Int,
            stretch: Double,
            before: Int,
        ) {
            val length = shape.samples * stretch
            val end = start + length.toInt()
            // Two rows beyond the end: the last point may be rounded up to the first of them.
            if (length < MIN_SAMPLES || end + 2 >= n) return
            val gain = 1 - distance(start, length, stretch) / DISTANCE - TEMPO_WEIGHT * abs(ln(stretch))
            if (gain <= 0) return
            val total = gain + (if (before >= 0) score[before] else 0.0)
            if (total <= score[end]) return
            score[end] = total
            reps[end] = 1 + (if (before >= 0) reps[before] else 0)
            first[end] = if (before >= 0) first[before] else start
            if (best < 0 || total > score[best]) best = end
        }

        /** How far the movement is from the shape; the mean orientation of the wrist counts less. */
        private fun distance(
            start: Int,
            length: Double,
            stretch: Double,
        ): Double {
            val offset = DoubleArray(RepAnalysis.AXES)
            var square = 0.0
            for (k in 0 until RepShape.POINTS) {
                val x = start + length * k / (RepShape.POINTS - 1)
                val i = x.toInt()
                val f = x - i
                val row = (skipped + i) * RepAnalysis.AXES
                for (d in 0 until RepAnalysis.AXES) {
                    var v = features[row + d] * (1 - f) + features[row + RepAnalysis.AXES + d] * f
                    if (d >= RepAnalysis.ACC_AXES) v *= stretch
                    v -= shape.points[k * RepAnalysis.AXES + d]
                    offset[d] += v
                    square += v * v
                }
            }
            square /= RepShape.POINTS
            for (d in 0 until RepAnalysis.AXES) {
                val mean = offset[d] / RepShape.POINTS
                square -= mean * mean * (if (d < RepAnalysis.ACC_AXES) 1 - POSTURE_WEIGHT else 1.0)
            }
            return sqrt(maxOf(0.0, square) / power)
        }
    }
}
