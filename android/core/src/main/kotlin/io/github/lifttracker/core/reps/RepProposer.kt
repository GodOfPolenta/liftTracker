// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.reps

/** The set the watch is counting. [reps] are those filled in, null when not set; [exercise] is its name. */
data class SetToCount(
    val id: String,
    val reps: Int?,
    val eachSide: Boolean,
    val exercise: String = "",
)

/** What [RepProposer] needs of a counter; [RepCounter] in the watch, a fake one in tests. */
interface SetCounter {
    fun clear()

    fun add(
        tS: Double,
        sample: DoubleArray,
    )

    fun count(shapes: List<RepShape>): RepCount?
}

private class SignalCounter : SetCounter {
    private val counter = RepCounter()

    override fun clear() = counter.clear()

    override fun add(
        tS: Double,
        sample: DoubleArray,
    ) = counter.add(tS, sample)

    override fun count(shapes: List<RepShape>) = counter.count(shapes)
}

/** Turns counts into the proposal for the set to do (`docs/rep-counting.md`, "Use on the watch"). Not thread-safe. */
class RepProposer(
    private val counter: SetCounter = SignalCounter(),
    private val book: ShapeBook = ShapeBook(),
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
        val found = counter.count(book.of(current.exercise)) ?: return proposal
        val old = proposal
        if (!doubtful(found, current) && (old == null || replaces(old, found))) {
            val reps = perSide(found.reps, current)
            // Both sides in one go are two movements.
            proposal = found.copy(reps = reps, shape = found.shape.takeIf { reps == found.reps })
        }
        return proposal
    }

    /** The set was confirmed with [reps]; true when its movement was learned. */
    fun confirmed(
        setId: String,
        reps: Int?,
    ): Boolean {
        val current = set?.takeIf { it.id == setId } ?: return false
        val shape = proposal?.takeIf { it.reps == reps }?.shape ?: return false
        book.add(current.exercise, shape)
        return true
    }

    /** A lone rep where a longer set is due is more often a movement of the setup. */
    private fun doubtful(
        found: RepCount,
        set: SetToCount,
    ) = found.known && found.reps == 1 && (set.reps ?: 0) >= LONGER_SET && found.score < MIN_LONE_SCORE

    private fun replaces(
        old: RepCount,
        found: RepCount,
    ): Boolean {
        val again = found.known && found.reps > 1 && found.startS >= old.endS + AGAIN_AFTER_S
        return again || overlap(old, found) || found.score >= old.score * MIN_SCORE_SHARE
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
        const val AGAIN_AFTER_S = 20.0
        const val LONGER_SET = 4
        const val MIN_LONE_SCORE = 0.15
    }
}
