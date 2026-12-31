// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.SnapshotExercise
import io.github.lifttracker.core.watch.SnapshotSet
import io.github.lifttracker.core.watch.WatchCardio
import io.github.lifttracker.core.watch.WatchView
import io.github.lifttracker.core.watch.WatchWorkout

private const val MS_PER_S = 1_000L

/** A set of a cardio exercise (`docs/watch-protocol.md`, "Cardio"). */
data class CardioState(
    val running: Boolean,
    /** Whole seconds since the start; null when not running, or when a recording does not say. */
    val elapsedS: Long? = null,
    /** The goal in seconds, else the one in metres. */
    val goalS: Int? = null,
    val goalM: Double? = null,
    /** Metres covered, known only while a machine is recorded. */
    val distanceM: Double? = null,
    /** The unit a distance is shown in, and how many metres it is. */
    val distanceLabel: String = KILOMETRE_LABEL,
    val distanceUnitM: Double = KILOMETRE_M,
    /** How full the ring is, 0 to 1; null without one. */
    val ring: Float? = null,
    val reached: Boolean = false,
    /** Just started by a tap: "Stop", where "Start" was, ignores a second one. */
    val locked: Boolean = false,
)

internal const val KILOMETRE_LABEL = "km"
internal const val KILOMETRE_M = 1_000.0

internal fun cardioState(
    set: SnapshotSet,
    exercise: SnapshotExercise,
    nowMs: Long,
): CardioState {
    val running = WatchCardio.running(set)
    val goalS = WatchCardio.goalSeconds(set)
    val since = set.startedMs?.let { nowMs - it }
    return CardioState(
        running = running,
        elapsedS = since?.coerceAtLeast(0)?.div(MS_PER_S),
        goalS = goalS,
        goalM = WatchCardio.goalMetres(set),
        distanceM = set.distanceM,
        distanceLabel = exercise.distanceLabel ?: KILOMETRE_LABEL,
        distanceUnitM = exercise.distanceUnitM?.takeIf { it > 0 } ?: KILOMETRE_M,
        // Before the start only the empty track of a time goal.
        ring = if (running) WatchCardio.progress(set, nowMs) else goalS?.let { 0f },
        reached = running && WatchCardio.reached(set, nowMs),
        locked = !set.recording && since != null && since in 0 until TAP_GUARD_MS,
    )
}

/**
 * What the ambient screen counts second by second: the end of the rest and the start of a timed set. Nothing
 * while a cardio set runs: once a minute is enough for it.
 */
fun ambientCounting(view: WatchView?): Pair<Long?, Long?> {
    val set = view?.current?.let(view.workout.sets::get)
    if (set != null && view.workout.exercises[set.ex].cardio && WatchCardio.running(set)) return null to null
    return view?.restEndMs to WatchWorkout.running(view)?.startedMs
}

internal fun cardioRecorded(view: WatchView): Boolean {
    val set = view.current?.let(view.workout.sets::get) ?: return false
    return set.recording && view.workout.exercises[set.ex].cardio
}
