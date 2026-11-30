// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.model

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ValidationTest {
    private val base = WorkoutSet(id = "s", workoutExerciseId = "e", position = 0)

    @Test
    fun `valid barbell set has no issues`() {
        val set = base.copy(loadKg = 100.0, loadMode = LoadMode.TOTAL, reps = 5, rir = 2)
        assertTrue(set.validate(unilateral = false).isEmpty())
    }

    @Test
    fun `load needs a load mode and vice versa`() {
        assertEquals(listOf(SetIssue.LOAD_WITHOUT_MODE), base.copy(loadKg = 20.0).validate(false))
        assertEquals(listOf(SetIssue.MODE_WITHOUT_LOAD), base.copy(loadMode = LoadMode.PER_HAND).validate(false))
    }

    @Test
    fun `unilateral exercises use reps per side`() {
        val perSide = base.copy(loadKg = 16.0, loadMode = LoadMode.PER_HAND, repsLeft = 8, repsRight = 7)
        assertTrue(perSide.validate(unilateral = true).isEmpty())
        assertEquals(listOf(SetIssue.BILATERAL_REPS_ON_UNILATERAL), base.copy(reps = 8).validate(unilateral = true))
        assertEquals(listOf(SetIssue.PER_SIDE_REPS_ON_BILATERAL), perSide.validate(unilateral = false))
    }

    @Test
    fun `out of range values are reported`() {
        val set = base.copy(loadKg = -1.0, loadMode = LoadMode.TOTAL, reps = -2, rpe = 11.0, rir = 12)
        assertEquals(
            listOf(
                SetIssue.NEGATIVE_LOAD,
                SetIssue.NEGATIVE_REPS,
                SetIssue.RPE_OUT_OF_RANGE,
                SetIssue.RIR_OUT_OF_RANGE,
            ),
            set.validate(unilateral = false),
        )
    }
}
