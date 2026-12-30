// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.BegunWorkout
import io.github.lifttracker.core.watch.EventQueue
import io.github.lifttracker.core.watch.OwnWorkout
import io.github.lifttracker.core.watch.SnapshotWorkout
import io.github.lifttracker.core.watch.WatchRoutines
import io.github.lifttracker.core.watch.WatchShown
import io.github.lifttracker.core.watch.WatchSnapshot
import io.github.lifttracker.core.watch.WatchView
import io.github.lifttracker.core.watch.begunSince

/**
 * The routines on the watch and the workout started from one of them, with their storage. Call it from the
 * service's thread.
 */
class WorkoutOwn(
    private val store: WorkoutStore,
    private val watch: String,
) {
    var routines: WatchRoutines? = store.loadRoutines()?.let(WatchRoutines::parse)
        private set

    private var own: SnapshotWorkout? = store.loadOwn()?.let(WatchSnapshot::parse)?.workout

    /** Ids of the prepared workouts started since the list was made. */
    val begun: Set<String> get() = store.begun.keys

    fun receive(
        list: WatchRoutines,
        json: String,
    ) {
        store.saveRoutines(json)
        store.begun = begunSince(store.begun, list.madeMs)
        routines = list
    }

    fun view(
        snapshot: WatchSnapshot?,
        queue: EventQueue,
    ): WatchView? = WatchShown.view(snapshot, own, queue, watch)

    /**
     * A copy of the prepared workout [from], stored before its `begin` is: a kill in between leaves a copy
     * nobody shows, never a `begin` without one. Null when the list no longer has it.
     */
    fun begin(
        from: String,
        atMs: Long,
    ): BegunWorkout? {
        val routine = routines?.find(from) ?: return null
        val copy = OwnWorkout.copy(routine, watch, atMs)
        store.saveOwn(copy.snapshot)
        own = copy.workout
        store.begun = store.begun + (from to atMs)
        store.shownWorkout = copy.workout.id
        return copy
    }

    /** The workout started last was thrown away: its routine takes its place again. */
    fun forgetLastBegun() {
        val last = store.begun.maxByOrNull { it.value } ?: return
        store.begun = store.begun - last.key
    }

    /** Once its `begin` is acknowledged the copy is of no more use. */
    fun dropAcknowledged(
        snapshot: WatchSnapshot?,
        queue: EventQueue,
    ) {
        val workout = own ?: return
        if (WatchShown.ownPending(workout, snapshot, queue, watch)) return
        own = null
        store.deleteOwn()
    }
}
