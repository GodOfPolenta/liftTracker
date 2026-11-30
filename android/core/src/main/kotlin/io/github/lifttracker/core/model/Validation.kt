// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.model

/** A rule of the data model that a value breaks. */
enum class SetIssue {
    LOAD_WITHOUT_MODE,
    MODE_WITHOUT_LOAD,
    NEGATIVE_LOAD,
    NEGATIVE_REPS,
    BILATERAL_REPS_ON_UNILATERAL,
    PER_SIDE_REPS_ON_BILATERAL,
    RPE_OUT_OF_RANGE,
    RIR_OUT_OF_RANGE,
}

private const val RPE_MIN = 1.0
private const val RPE_MAX = 10.0
private const val RIR_MAX = 10

/**
 * Checks a logged set against the data model rules: explicit load (`load_kg` always
 * with `load_mode`), reps per side for unilateral exercises, plausible RPE/RIR.
 */
fun WorkoutSet.validate(unilateral: Boolean): List<SetIssue> {
    val issues = mutableListOf<SetIssue>()
    if (loadKg != null && loadMode == null) issues += SetIssue.LOAD_WITHOUT_MODE
    if (loadKg == null && loadMode != null) issues += SetIssue.MODE_WITHOUT_LOAD
    if (loadKg != null && loadKg < 0) issues += SetIssue.NEGATIVE_LOAD
    if (listOfNotNull(reps, repsLeft, repsRight).any { it < 0 }) issues += SetIssue.NEGATIVE_REPS
    if (unilateral && reps != null) issues += SetIssue.BILATERAL_REPS_ON_UNILATERAL
    if (!unilateral && (repsLeft != null || repsRight != null)) issues += SetIssue.PER_SIDE_REPS_ON_BILATERAL
    if (rpe != null && rpe !in RPE_MIN..RPE_MAX) issues += SetIssue.RPE_OUT_OF_RANGE
    if (rir != null && rir !in 0..RIR_MAX) issues += SetIssue.RIR_OUT_OF_RANGE
    return issues
}
