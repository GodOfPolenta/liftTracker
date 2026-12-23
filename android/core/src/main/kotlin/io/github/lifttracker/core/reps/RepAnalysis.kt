// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.reps

import kotlin.math.abs
import kotlin.math.ln

/**
 * The steps of `docs/rep-counting.md`, in the order of the Python reference (`rep_counter.py`).
 * Rows and resampled cycles are flat arrays of [AXES] values per row.
 */
internal object RepAnalysis {
    const val RATE_HZ = 25
    const val MAX_BUFFER_S = 120
    const val MAX_GAP_S = 0.5
    const val AXES = 6
    const val ACC_AXES = 3
    private const val SMOOTH_SAMPLES = 5
    private const val GYRO_WEIGHT = 1.2
    private const val MIN_SWING_ACC = 0.8
    private const val MIN_SWING_GYRO = 0.6
    private const val MIN_CYCLE_S = 0.6
    private const val MAX_CYCLE_S = 8.0
    private const val CYCLE_POINTS = 16
    private const val SIMILARITY_MIN = 0.45
    private const val TEMPO_WEIGHT = 0.5
    private const val MAX_TEMPO_CHANGE = 0.8
    private const val MAX_AGE_S = 30.0
    private const val VOTE_MIN = 0.8
    private const val MIN_SCORE = 0.8
    private const val MIN_PEAKS = 3
    private const val POWER_FLOOR = 1e-9
    private const val SHAPE_MIN_REPS = 5
    private const val SHAPE_BELOW = 7

    /** Reps with the start and end (row indices) and the score of the best chain. */
    class Found(
        val reps: Int,
        val start: Int,
        val end: Int,
        val score: Double,
        val known: Boolean = false,
        val shape: RepShape? = null,
    )

    private class Chain(
        val score: Double,
        val peaks: IntArray,
    )

    private class Candidate(
        val chain: Chain,
        val line: DoubleArray,
    )

    fun countRows(
        rows: DoubleArray,
        shapes: List<RepShape>,
    ): Found? {
        if (rows.size / AXES < 2 * SMOOTH_SAMPLES) return null
        val signal = smooth(smooth(rows))
        val features = DoubleArray(signal.size) { if (it % AXES < ACC_AXES) signal[it] else signal[it] * GYRO_WEIGHT }
        val alike = repeated(signal, features)
        val known = RepShapes.match(features, shapes) ?: return alike
        return when {
            alike == null -> known
            alike.reps >= SHAPE_BELOW || alike.reps - known.reps > 1 -> alike
            // The same set found both ways can still teach.
            alike.reps == known.reps -> Found(known.reps, known.start, known.end, known.score, true, alike.shape)
            else -> known
        }
    }

    /** The movement whose cycles look most alike, whatever it is. */
    private fun repeated(
        signal: DoubleArray,
        features: DoubleArray,
    ): Found? {
        val found = candidates(signal, features)
        if (found.isEmpty()) return null
        val top = found.maxOf { it.chain.score }
        if (top < MIN_SCORE) return null
        // Stable sort: with equal scores the first axis wins.
        val bouts =
            found
                .sortedByDescending { it.chain.score }
                .filter { it.chain.score >= VOTE_MIN * top }
                .map { RepEnds.settle(features, it.line, it.chain.peaks, it.chain.score) }
        val best = bouts[0]
        val reps = RepEnds.vote(bouts)
        if (reps < MIN_PEAKS - 1) return null
        // Learn from the best axis that saw exactly these reps.
        val whole = if (reps >= SHAPE_MIN_REPS) bouts.find { it.halves == 2 * reps } else null
        val shape = whole?.let { RepShapes.learn(features, it.cuts) }
        return Found(reps, best.start, best.end, best.score, shape = shape)
    }

    /** The best chain of each list of peaks, with the axis turned so that its peaks are highs. */
    private fun candidates(
        signal: DoubleArray,
        features: DoubleArray,
    ): List<Candidate> {
        val found = ArrayList<Candidate>(2 * AXES)
        for (axis in 0 until AXES) {
            val line = DoubleArray(signal.size / AXES) { signal[it * AXES + axis] }
            val (highs, lows) = extremes(line, if (axis < ACC_AXES) MIN_SWING_ACC else MIN_SWING_GYRO)
            bestChain(features, highs)?.let { found.add(Candidate(it, line)) }
            bestChain(features, lows)?.let { chain ->
                found.add(Candidate(chain, DoubleArray(line.size) { -line[it] }))
            }
        }
        return found
    }

    /** Centred moving average; the first and last rows are repeated beyond the ends. */
    private fun smooth(rows: DoubleArray): DoubleArray {
        val n = rows.size / AXES
        val half = SMOOTH_SAMPLES / 2
        val out = DoubleArray(rows.size)
        for (i in 0 until n) {
            for (k in 0 until AXES) {
                val sum = RepMath.Sum()
                for (j in i - half..i + half) sum.add(rows[j.coerceIn(0, n - 1) * AXES + k])
                out[i * AXES + k] = sum.total() / SMOOTH_SAMPLES
            }
        }
        return out
    }

    /** Highs and lows separated by a movement of more than [swing]. */
    private fun extremes(
        line: DoubleArray,
        swing: Double,
    ): Pair<IntArray, IntArray> {
        val highs = IntArray(line.size)
        val lows = IntArray(line.size)
        var highCount = 0
        var lowCount = 0
        var direction = 0
        var high = line[0]
        var low = line[0]
        var highAt = 0
        var lowAt = 0
        for (i in line.indices) {
            val v = line[i]
            if (v > high) {
                high = v
                highAt = i
            }
            if (v < low) {
                low = v
                lowAt = i
            }
            if (direction >= 0 && v < high - swing) {
                highs[highCount++] = highAt
                direction = -1
                low = v
                lowAt = i
            } else if (direction <= 0 && v > low + swing) {
                lows[lowCount++] = lowAt
                direction = 1
                high = v
                highAt = i
            }
        }
        return highs.copyOf(highCount) to lows.copyOf(lowCount)
    }

    /** The pairs of peaks a cycle apart, ordered by their second peak, and their shapes. */
    private class Cycles(
        features: DoubleArray,
        peaks: IntArray,
    ) {
        /** Cycles ending at peak j are `firstOf[j] until firstOf[j + 1]`. */
        val firstOf = IntArray(peaks.size + 1)
        val from: IntArray
        val to: IntArray
        val shape: DoubleArray
        val power: DoubleArray

        init {
            for (j in peaks.indices) {
                var count = 0
                forEachStart(peaks, j) { count++ }
                firstOf[j + 1] = firstOf[j] + count
            }
            val total = firstOf[peaks.size]
            from = IntArray(total)
            to = IntArray(total)
            shape = DoubleArray(total * SHAPE)
            power = DoubleArray(total)
            var q = 0
            for (j in peaks.indices) {
                forEachStart(peaks, j) { i ->
                    val step = (peaks[j] - peaks[i]).toDouble() / CYCLE_POINTS
                    RepMath.resample(features, peaks[i], step, CYCLE_POINTS, shape, q * SHAPE)
                    RepMath.centre(shape, q * SHAPE, SHAPE)
                    from[q] = i
                    to[q] = j
                    power[q] = RepMath.energy(shape, q * SHAPE, SHAPE)
                    q++
                }
            }
        }

        private inline fun forEachStart(
            peaks: IntArray,
            j: Int,
            action: (Int) -> Unit,
        ) {
            var i = j - 1
            while (i >= 0 && peaks[j] - peaks[i] <= MAX_CYCLE_S * RATE_HZ) {
                if (peaks[j] - peaks[i] >= MIN_CYCLE_S * RATE_HZ) action(i)
                i--
            }
        }
    }

    private const val SHAPE = CYCLE_POINTS * AXES

    /** The chain of peaks whose consecutive cycles look most alike and keep the tempo. */
    private fun bestChain(
        features: DoubleArray,
        peaks: IntArray,
    ): Chain? {
        val cycles = Cycles(features, peaks)
        val from = cycles.from
        val to = cycles.to
        val score = DoubleArray(from.size)
        val back = IntArray(from.size) { -1 }
        var best = -1
        val oldest = features.size / AXES - MAX_AGE_S * RATE_HZ
        for (q in from.indices) {
            val length = peaks[to[q]] - peaks[from[q]]
            for (r in cycles.firstOf[from[q]] until cycles.firstOf[from[q] + 1]) {
                val tempo = abs(ln(length.toDouble() / (peaks[to[r]] - peaks[from[r]])))
                if (tempo > MAX_TEMPO_CHANGE) continue
                val apart = RepMath.distance2(cycles.shape, q * SHAPE, cycles.shape, r * SHAPE, SHAPE)
                val alike = 1 - apart / (cycles.power[q] + cycles.power[r] + POWER_FLOOR)
                val s = score[r] + alike - SIMILARITY_MIN - TEMPO_WEIGHT * tempo
                if (s > score[q]) {
                    score[q] = s
                    back[q] = r
                }
            }
            if (peaks[to[q]] >= oldest && score[q] > (if (best >= 0) score[best] else 0.0)) best = q
        }
        if (best < 0) return null
        val out = IntArray(peaks.size)
        var at = out.size - 1
        out[at] = peaks[to[best]]
        var q = best
        while (q >= 0) {
            out[--at] = peaks[from[q]]
            q = back[q]
        }
        return if (out.size - at >= MIN_PEAKS) Chain(score[best], out.copyOfRange(at, out.size)) else null
    }
}
