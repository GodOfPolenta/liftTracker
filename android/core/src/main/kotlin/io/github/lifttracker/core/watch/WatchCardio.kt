// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject

/** The rules of `docs/watch-protocol.md`, "Cardio", for a set of a cardio exercise. */
object WatchCardio {
    private const val MS_PER_S = 1_000L

    /** A recording without `started_ms` is running too: its time is not known. */
    fun running(set: SnapshotSet): Boolean = set.startedMs != null || set.recording

    /** The goal in seconds, which counts before the one in metres. */
    fun goalSeconds(set: SnapshotSet): Int? = set.goalS?.takeIf { it > 0 }

    /** The goal in metres, only without one in seconds. */
    fun goalMetres(set: SnapshotSet): Double? = set.goalM?.takeIf { it > 0 && goalSeconds(set) == null }

    /** How far along the goal is, 0 to 1; null without a goal or without what it is measured by. */
    fun progress(
        set: SnapshotSet,
        nowMs: Long,
    ): Float? {
        val seconds = goalSeconds(set)
        val done =
            if (seconds != null) {
                set.startedMs?.let { (nowMs - it).coerceAtLeast(0) / MS_PER_S / seconds.toDouble() }
            } else {
                val metres = goalMetres(set)
                if (metres != null) set.distanceM?.let { it / metres } else null
            }
        return done?.coerceIn(0.0, 1.0)?.toFloat()
    }

    fun reached(
        set: SnapshotSet,
        nowMs: Long,
    ): Boolean = progress(set, nowMs) == 1f

    /**
     * Whether a snapshot brings the distance goal of [set] to be signalled: at or beyond it, and not signalled
     * before ([signalled]). A goal in seconds is signalled at its time instead ([WatchWorkout.signalTimes]).
     */
    fun distanceGoalDue(
        set: SnapshotSet,
        signalled: Boolean,
    ): Boolean {
        val goal = goalMetres(set) ?: return false
        val covered = set.distanceM ?: return false
        return !signalled && covered >= goal
    }

    /**
     * [snapshot] with `distance_m` = [metres] on the set [setId] of the workout [workoutId]; unknown fields stay.
     * As it was without [metres], for another workout or set, and when it is not a snapshot.
     */
    fun withDistance(
        snapshot: String,
        workoutId: String,
        setId: String,
        metres: Double?,
    ): String {
        if (metres == null) return snapshot
        return try {
            val root = Json.parseToJsonElement(snapshot).obj()
            val workout = root.value("workout")?.obj()
            if (workout == null || workout.text("id") != workoutId) return snapshot
            val sets = workout.array("sets")
            if (sets.none { it.obj().text("id") == setId }) return snapshot
            val changed =
                sets.map {
                    val set = it.obj()
                    if (set.text("id") == setId) {
                        JsonObject(set + ("distance_m" to plainNumber(metres)))
                    } else {
                        set
                    }
                }
            JsonObject(root + ("workout" to JsonObject(workout + ("sets" to JsonArray(changed))))).toString()
        } catch (_: IllegalArgumentException) {
            snapshot
        }
    }
}
