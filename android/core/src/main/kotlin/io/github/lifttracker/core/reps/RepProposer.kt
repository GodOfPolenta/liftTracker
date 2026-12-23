// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.reps

/** The set the watch is counting. [reps] are those filled in, null when not set. */
data class SetToCount(
    val id: String,
    val reps: Int?,
    val eachSide: Boolean,
)

/** What [RepProposer] needs of a counter; [RepCounter] in the watch, a fake one in tests. */
interface SetCounter {
    fun clear()

    fun add(
        tS: Double,
        sample: DoubleArray,
    )

    fun count(): RepCount?
}

private class SignalCounter : SetCounter {
    private val counter = RepCounter()

    override fun clear() = counter.clear()

    override fun add(
        tS: Double,
        sample: DoubleArray,
    ) = counter.add(tS, sample)

    override fun count() = counter.count()
}

/** Turns counts into the proposal for the set to do (`docs/rep-counting.md`, "Use on the watch"). Not thread-safe. */
class RepProposer(
    private val counter: SetCounter = SignalCounter(),
) {
    var set: SetToCount? = null
        private set

    /** The reps proposed for [set], or null while nothing was counted. */
    var proposal: RepCount? = null
        private set

    /** The set to do, or null when nothing is to be counted. Another set starts afresh. */
    fun setToDo(next: SetToCount?) {
        if (next?.id != set?.id) {
            counter.clear()
            proposal = null
        }
        set = next
    }

    /** See [RepCounter.add]; ignored without a set. */
    fun add(
        tS: Double,
        sample: DoubleArray,
    ) {
        if (set != null) counter.add(tS, sample)
    }

    /** Asks for a count and returns the proposal, which it may have replaced. */
    fun count(): RepCount? {
        val current = set ?: return null
        val found = counter.count() ?: return proposal
        val old = proposal
        if (old == null || overlap(old, found) || found.score >= old.score * MIN_SCORE_SHARE) {
            proposal = found.copy(reps = perSide(found.reps, current))
        }
        return proposal
    }

    private fun overlap(
        a: RepCount,
        b: RepCount,
    ) = a.startS < b.endS && b.startS < a.endS

    /** Both sides seen in one go are halved, half a rep rounded up. */
    private fun perSide(
        reps: Int,
        set: SetToCount,
    ): Int {
        val filled = set.reps ?: return reps
        val bothSides = set.eachSide && filled > 0 && reps > filled * BOTH_SIDES_ABOVE
        return if (bothSides) (reps + 1) / 2 else reps
    }

    private companion object {
        const val MIN_SCORE_SHARE = 0.5
        const val BOTH_SIDES_ABOVE = 1.5
    }
}
