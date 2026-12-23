// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import io.github.lifttracker.core.reps.SetToCount

/** What the watch shows: the last snapshot with the queue applied on top. */
data class WatchView(
    val workout: SnapshotWorkout,
    /** Index of the set to do, the first not done; null when all are done. */
    val current: Int?,
    /** End of the running rest, which may be in the past; null without one. */
    val restEndMs: Long?,
    /** Length of that rest, 0 when unknown; for the progress arc. */
    val restS: Int,
    /** Id of the set done last. */
    val lastDone: String?,
)

/** The rules of `docs/watch-protocol.md` for the watch, free of any Android type. */
object WatchWorkout {
    private const val FALLBACK_STEP = 2.5
    private const val FALLBACK_MIN_TOP = 100.0
    private const val FALLBACK_MAX_TOP = 1_000.0
    private const val MAX_REPS = 100
    private const val MS_PER_S = 1_000L

    /** Null when no workout is in progress. */
    fun view(
        snapshot: WatchSnapshot?,
        queue: EventQueue,
        watch: String,
    ): WatchView? {
        val workout = snapshot?.workout ?: return null
        val applied = Applied(workout)
        val ack = snapshot.acks[watch] ?: 0
        queue.events
            .filter { it.seq > ack && it.workout == workout.id }
            .forEach(applied::apply)
        val sets = applied.sets
        return WatchView(
            workout = workout.copy(sets = sets),
            current = sets.indexOfFirst { !it.done }.takeIf { it >= 0 },
            restEndMs = applied.restEndMs,
            restS = applied.restS,
            lastDone = applied.lastDone ?: sets.lastOrNull { it.done }?.id,
        )
    }

    private class Applied(
        workout: SnapshotWorkout,
    ) {
        val sets = workout.sets.toMutableList()
        var restEndMs = workout.restEndMs
        var restS = sets.lastOrNull { it.done }?.restS ?: 0
        var lastDone: String? = null

        fun apply(event: WatchEvent) {
            val index = sets.indexOfFirst { it.id == event.set }
            if (index < 0) return
            when (event.type) {
                WatchEventType.DONE -> done(index, event)
                WatchEventType.UNDO -> undo(index)
            }
        }

        private fun done(
            index: Int,
            event: WatchEvent,
        ) {
            val old = sets[index]
            // The first confirmation wins.
            if (old.done) return
            sets[index] = old.copy(load = event.load, reps = event.reps, done = true)
            // Reps stay on their set, unless the later ones have none, or the planned reps are a range
            // (repsFollow) and the later one had the same load and reps.
            for (i in index + 1 until sets.size) {
                val later = sets[i]
                if (later.done || later.ex != old.ex || later.type != old.type) continue
                val sameLoad = later.load == old.load
                val fills = old.reps == null && later.reps == null
                val follows = old.repsFollow && sameLoad && later.reps == old.reps
                sets[i] =
                    later.copy(
                        load = if (sameLoad) event.load else later.load,
                        reps = if (fills || follows) event.reps else later.reps,
                    )
            }
            restEndMs = if (old.restS > 0) event.atMs + old.restS * MS_PER_S else null
            restS = old.restS
            lastDone = old.id
        }

        private fun undo(index: Int) {
            val old = sets[index]
            if (!old.done) return
            sets[index] = old.copy(done = false)
            restEndMs = null
            restS = 0
            if (lastDone == old.id) lastDone = null
        }
    }

    /**
     * The loads the picker offers: those the gym can make ([list]) and the current one. Without a list, steps
     * of 2.5 up to twice the current load and at least 100. A null option only while the load is not set.
     */
    fun loadOptions(
        list: List<Double>?,
        current: Double?,
    ): List<Double?> {
        val base =
            if (list.isNullOrEmpty()) {
                val top = ((current ?: 0.0) * 2).coerceIn(FALLBACK_MIN_TOP, FALLBACK_MAX_TOP)
                (0..(top / FALLBACK_STEP).toInt()).map { it * FALLBACK_STEP }
            } else {
                list
            }
        val merged = (base + listOfNotNull(current)).distinct().sorted()
        return if (current == null) listOf(null) + merged else merged
    }

    /** 0 to 100 reps, the current value and the counted one; a null option only while the reps are not set. */
    fun repsOptions(
        current: Int?,
        counted: Int? = null,
    ): List<Int?> {
        val merged = ((0..MAX_REPS).toList() + listOfNotNull(current, counted)).distinct().sorted()
        return if (current == null) listOf(null) + merged else merged
    }

    /** The set to do when the watch is to count its reps, else null. */
    fun setToCount(view: WatchView?): SetToCount? {
        val set = view?.current?.let(view.workout.sets::get) ?: return null
        val exercise = view.workout.exercises[set.ex]
        return if (exercise.count) SetToCount(set.id, set.reps, exercise.eachSide, exercise.name) else null
    }

    /** The loads list of the exercise of [set], or null when it has none. */
    fun loadsOf(
        workout: SnapshotWorkout,
        set: SnapshotSet,
    ): List<Double>? = workout.exercises[set.ex].loads?.let(workout.loads::getOrNull)
}
