// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.reps

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class RepProposerTest {
    private class FakeCounter : SetCounter {
        var next: RepCount? = null
        var cleared = 0
        var samples = 0

        override fun clear() {
            cleared++
            next = null
        }

        override fun add(
            tS: Double,
            sample: DoubleArray,
        ) {
            samples++
        }

        override fun count() = next
    }

    private val counter = FakeCounter()
    private val proposer = RepProposer(counter)

    private fun set(
        id: String = "a",
        reps: Int? = 10,
        eachSide: Boolean = false,
    ) = SetToCount(id, reps, eachSide)

    private fun count(
        reps: Int,
        startS: Double,
        endS: Double,
        score: Double,
    ): Int? {
        counter.next = RepCount(reps, startS, endS, score)
        return proposer.count()?.reps
    }

    @Test
    fun `the first count is the proposal and stays when nothing is found`() {
        proposer.setToDo(set())
        assertNull(proposer.count())
        assertEquals(8, count(8, 10.0, 30.0, 4.0))
        counter.next = null
        assertEquals(8, proposer.count()?.reps)
    }

    @Test
    fun `an overlapping count replaces it, a later one only with half the score`() {
        proposer.setToDo(set())
        count(8, 10.0, 30.0, 4.0)
        assertEquals(9, count(9, 29.0, 33.0, 0.9))
        assertEquals(9, count(5, 60.0, 70.0, 0.4))
        assertEquals(5, count(5, 60.0, 70.0, 0.45))
    }

    @Test
    fun `another set clears, the same set with other reps does not`() {
        proposer.setToDo(set())
        count(8, 10.0, 30.0, 4.0)
        proposer.setToDo(set(reps = 12))
        assertEquals(8, proposer.proposal?.reps)
        assertEquals(1, counter.cleared)
        proposer.setToDo(set("b"))
        assertNull(proposer.proposal)
        assertNull(proposer.count())
        assertEquals(2, counter.cleared)
        // Back to the first one, as after an undo: nothing is remembered.
        proposer.setToDo(set())
        assertNull(proposer.proposal)
        assertEquals(3, counter.cleared)
    }

    @Test
    fun `nothing is counted without a set`() {
        proposer.add(0.0, DoubleArray(6))
        counter.next = RepCount(8, 0.0, 1.0, 4.0)
        assertNull(proposer.count())
        assertEquals(0, counter.samples)
        proposer.setToDo(set())
        proposer.add(0.0, DoubleArray(6))
        assertEquals(1, counter.samples)
    }

    @Test
    fun `both sides seen in one go are halved, half a rep up`() {
        fun proposed(
            found: Int,
            set: SetToCount,
        ): Int? {
            proposer.setToDo(null)
            proposer.setToDo(set)
            return count(found, 0.0, 10.0, 4.0)
        }
        assertEquals(10, proposed(19, set(eachSide = true)))
        assertEquals(10, proposed(20, set(eachSide = true)))
        assertEquals(15, proposed(15, set(eachSide = true)))
        assertEquals(8, proposed(16, set(eachSide = true)))
        assertEquals(20, proposed(20, set()))
        assertEquals(20, proposed(20, set(reps = null, eachSide = true)))
        assertEquals(20, proposed(20, set(reps = 0, eachSide = true)))
    }
}
