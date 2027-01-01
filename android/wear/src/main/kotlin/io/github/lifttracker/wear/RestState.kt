// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.WatchView

/**
 * Whether the rest is shown with the time left and the values to do: while it runs, before a set with load, reps or
 * a time to hold whose values are all known, until the numbers are asked for ([numbersSetId]). A cardio set has its
 * own.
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

/** With the wrist down the rest keeps its places. The numbers that had been asked for cannot be changed there. */
fun dimsInPlace(set: SetToDo): Boolean = showsRest(set, numbersSetId = null)

/** How long the rest takes to give way to the numbers. */
const val REST_FADE_MS = 300

/** The turn of the crown that brings the numbers back changes none of them: nor what follows it at once. */
fun swallowsTurn(
    resting: Boolean,
    sinceOpenedMs: Long?,
): Boolean = resting || (sinceOpenedMs != null && sinceOpenedMs < REST_FADE_MS)

/**
 * Which of the [heights] of the time left, the largest first, fits in [room]: the first that does, else the last.
 */
fun restTimeSize(
    room: Float,
    heights: List<Float>,
): Int = heights.indexOfFirst { it <= room }.takeIf { it >= 0 } ?: heights.lastIndex

/** How long the numbers called back during a rest stay without a touch or the crown. */
const val NUMBERS_STAY_MS = 8_000L

/**
 * In how long the rest comes back over numbers that were asked for, [sinceTouchMs] after the last touch or turn of
 * the crown. Null with a screen reader, which takes its time: they stay.
 */
fun restReturnsInMs(
    sinceTouchMs: Long,
    screenReader: Boolean,
): Long? = if (screenReader) null else (NUMBERS_STAY_MS - sinceTouchMs).coerceAtLeast(0)

/** Of [REST_FADE_MS], what the rest takes to go; the numbers come after. */
private const val REST_OUT = 0.4f

/** Both with [left] going from 1, the rest, to 0, the numbers, at an even pace. */
fun restAlpha(left: Float): Float = ((left - (1 - REST_OUT)) / REST_OUT).coerceIn(0f, 1f)

fun numbersAlpha(left: Float): Float = ((1 - REST_OUT - left) / (1 - REST_OUT)).coerceIn(0f, 1f)

/** How long the picture of a new exercise stays, how long it takes to come and to go. */
const val PICTURE_MS = 2_500L
const val PICTURE_IN_MS = 250
const val PICTURE_OUT_MS = 300

/** With this much rest left or less, the picture is not shown any more. */
const val PICTURE_LEAST_REST_S = 5L

/** The icon of the exercise [ex], while none of its sets is done; not of cardio. */
internal fun pictureOf(
    view: WatchView,
    ex: Int,
): String? {
    val exercise = view.workout.exercises[ex]
    val begun = view.workout.sets.any { it.ex == ex && it.done }
    return exercise.icon.takeIf { !begun && !exercise.cardio }
}

/** Whether the picture of [set] is shown: it has one, and [pastSetId] is not the set that had its turn. */
fun showsPicture(
    set: SetToDo,
    pastSetId: String?,
): Boolean = set.picture != null && set.setId != pastSetId

/**
 * Whether the picture is given up at the moment [set] comes due: with nobody to see it ([unseen]: wrist down, list
 * open, screen reader), or with its rest almost over. It is not made up for later.
 */
fun picturePast(
    set: SetToDo,
    unseen: Boolean,
): Boolean = unseen || (set.rest != null && set.rest.leftS <= PICTURE_LEAST_REST_S)
