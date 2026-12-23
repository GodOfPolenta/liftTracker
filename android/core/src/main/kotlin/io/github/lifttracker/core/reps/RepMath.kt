// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.reps

import kotlin.math.abs

/** Arithmetic on flat rows of [RepAnalysis.AXES] values, matching the Python reference. */
internal object RepMath {
    /**
     * Compensated (Neumaier) summation: what `sum()` does with floats in Python 3.12, so that
     * ties and near ties fall the same way in both implementations.
     */
    class Sum {
        private var high = 0.0
        private var low = 0.0

        fun add(x: Double) {
            val t = high + x
            low += if (abs(high) >= abs(x)) (high - t) + x else (x - t) + high
            high = t
        }

        fun total(): Double = if (low != 0.0 && low.isFinite()) high + low else high
    }

    /** Writes [points] rows, [step] apart from [start], into [out] from row offset [at]. */
    fun resample(
        features: DoubleArray,
        start: Int,
        step: Double,
        points: Int,
        out: DoubleArray,
        at: Int,
    ) {
        val last = features.size / RepAnalysis.AXES - 1
        for (k in 0 until points) {
            val x = start + step * k
            val i = minOf(x.toInt(), last)
            val f = x - i
            val a = i * RepAnalysis.AXES
            val b = minOf(i + 1, last) * RepAnalysis.AXES
            for (d in 0 until RepAnalysis.AXES) {
                out[at + k * RepAnalysis.AXES + d] =
                    features[a + d] * (1 - f) + features[b + d] * f
            }
        }
    }

    /** Takes the mean of each axis off the `length` values from [at]. */
    fun centre(
        values: DoubleArray,
        at: Int,
        length: Int,
    ) {
        for (d in 0 until RepAnalysis.AXES) {
            val sum = Sum()
            for (i in at + d until at + length step RepAnalysis.AXES) sum.add(values[i])
            val mean = sum.total() / (length / RepAnalysis.AXES)
            for (i in at + d until at + length step RepAnalysis.AXES) values[i] -= mean
        }
    }

    fun energy(
        values: DoubleArray,
        at: Int,
        length: Int,
    ): Double {
        val sum = Sum()
        for (i in at until at + length) sum.add(values[i] * values[i])
        return sum.total()
    }

    fun distance2(
        a: DoubleArray,
        aAt: Int,
        b: DoubleArray,
        bAt: Int,
        length: Int,
    ): Double {
        val sum = Sum()
        for (i in 0 until length) {
            val d = a[aAt + i] - b[bAt + i]
            sum.add(d * d)
        }
        return sum.total()
    }

    fun median(values: DoubleArray): Double {
        val s = values.sortedArray()
        val m = s.size / 2
        return if (s.size % 2 == 1) s[m] else (s[m - 1] + s[m]) / 2
    }
}
