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
