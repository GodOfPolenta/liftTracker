// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

/**
 * Whether the rest is shown with the icon and the values to do: while it runs, before a set with load, reps or a time
 * to hold whose values are all known, until the numbers are asked for ([numbersSetId]). A cardio set has its own.
 */
fun showsRest(
    set: SetToDo,
    numbersSetId: String?,
): Boolean {
    val running = set.rest != null && set.rest.leftS > 0 && set.timer == null && set.cardio == null
    val something = set.timed || set.weighted || !set.noReps
    val missing =
        (set.weighted && set.load == null) ||
            (!set.noReps && set.reps == null) ||
            (set.timed && set.goalS == null)
    return running && something && !missing && set.setId != numbersSetId
}

/** How long the rest takes to give way to the numbers. */
const val REST_FADE_MS = 300

/** The turn of the crown that brings the numbers back changes none of them: nor what follows it at once. */
fun swallowsTurn(
    resting: Boolean,
    sinceOpenedMs: Long?,
): Boolean = resting || (sinceOpenedMs != null && sinceOpenedMs < REST_FADE_MS)

/** The side of the icon in [room], under which the values take [values]; null where there is no room for one. */
fun restIconSize(
    room: Float,
    values: Float,
    most: Float,
    least: Float,
): Float? = minOf(most, room - values).takeIf { it >= least }
