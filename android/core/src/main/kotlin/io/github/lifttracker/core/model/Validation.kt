// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.model

private const val RPE_MIN = 1.0
private const val RPE_MAX = 10.0
private const val RIR_MAX = 10

/**
 * Checks a logged set against the data model rules: explicit load (`load_kg` always
 * with `load_mode`), reps per side for unilateral exercises, plausible RPE/RIR.
 */
fun WorkoutSet.validate(unilateral: Boolean): List<SetIssue> = loadIssues() + repIssues(unilateral) + effortIssues()

private fun WorkoutSet.loadIssues(): List<SetIssue> =
    buildList {
        if (loadKg != null && loadMode == null) add(SetIssue.LOAD_WITHOUT_MODE)
        if (loadKg == null && loadMode != null) add(SetIssue.MODE_WITHOUT_LOAD)
        if (loadKg != null && loadKg < 0) add(SetIssue.NEGATIVE_LOAD)
    }

private fun WorkoutSet.repIssues(unilateral: Boolean): List<SetIssue> =
    buildList {
        if (listOfNotNull(reps, repsLeft, repsRight).any { it < 0 }) add(SetIssue.NEGATIVE_REPS)
        if (unilateral && reps != null) add(SetIssue.BILATERAL_REPS_ON_UNILATERAL)
        if (!unilateral && (repsLeft != null || repsRight != null)) add(SetIssue.PER_SIDE_REPS_ON_BILATERAL)
    }

private fun WorkoutSet.effortIssues(): List<SetIssue> =
    buildList {
        if (rpe != null && rpe !in RPE_MIN..RPE_MAX) add(SetIssue.RPE_OUT_OF_RANGE)
        if (rir != null && rir !in 0..RIR_MAX) add(SetIssue.RIR_OUT_OF_RANGE)
    }
