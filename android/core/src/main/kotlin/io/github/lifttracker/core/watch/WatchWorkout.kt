// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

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
    /** Started on this watch and not yet acknowledged by the phone. */
    val own: Boolean = false,
) {
    /** Whether the watch offers to finish the workout. */
    val canFinish: Boolean get() = own || workout.canEnd

    val doneSets: Int get() = workout.sets.count { it.done }
}

/** The set whose pushes the watch is to measure; [reps] are those filled in, null when not set. */
data class SetToMeasure(
    val id: String,
    val reps: Int?,
)

/** The rules of `docs/watch-protocol.md` for the watch, free of any Android type. */
object WatchWorkout {
    private const val FALLBACK_STEP = 2.5
    private const val FALLBACK_MIN_TOP = 100.0
    private const val FALLBACK_MAX_TOP = 1_000.0
    private const val MAX_REPS = 100
    private const val MS_PER_S = 1_000L

    /** From the tap to the start of the time of a timed set, to get into position. */
    const val TIMER_LEAD_MS = 5_000L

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
        // Only the set to do can be running, and then there is no rest.
        val current = sets.indexOfFirst { !it.done }.takeIf { it >= 0 }
        sets.indices.forEach { if (it != current) sets[it] = sets[it].copy(startedMs = null) }
        if (current != null && sets[current].startedMs != null) {
            applied.restEndMs = null
            applied.restS = 0
        }
        return WatchView(
            workout = workout.copy(sets = sets),
            current = current,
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
                WatchEventType.START -> start(index, event)
                // Of the whole workout: they have no set, and what they change is in [WatchShown].
                WatchEventType.BEGIN, WatchEventType.END -> Unit
            }
        }

        private fun done(
            index: Int,
            event: WatchEvent,
        ) {
            val old = sets[index]
            // The first confirmation wins.
            if (old.done) return
            sets[index] = old.copy(load = event.load, reps = event.reps, done = true, startedMs = null)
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
            if (!old.done) {
                // Cancels a running time and nothing else.
                sets[index] = old.copy(startedMs = null)
                return
            }
            sets[index] = old.copy(done = false, startedMs = null)
            restEndMs = null
            restS = 0
            if (lastDone == old.id) lastDone = null
        }

        private fun start(
            index: Int,
            event: WatchEvent,
        ) {
            val old = sets[index]
            // The first start wins; a set that is not the one to do is never running.
            if (old.done || old.startedMs != null || index != sets.indexOfFirst { !it.done }) return
            sets[index] = old.copy(startedMs = event.atMs)
            restEndMs = null
            restS = 0
        }
    }

    /** The set to do when its time runs or is about to, else null. */
    fun running(view: WatchView?): SnapshotSet? =
        view?.current?.let(view.workout.sets::get)?.takeIf { it.startedMs != null }

    /** The seconds held when stopped at [nowMs], as shown; null below one: the start is cancelled, not a set. */
    fun heldSeconds(
        startedMs: Long,
        nowMs: Long,
    ): Int? = (nowMs - startedMs).floorDiv(MS_PER_S).toInt().takeIf { it >= 1 }

    /**
     * When a running time signals: at its start, unless [atStart] is false as for a cardio set, and, with a
     * goal, when that is reached.
     */
    fun signalTimes(
        startedMs: Long,
        goalS: Int?,
        atStart: Boolean = true,
    ): List<Long> =
        listOfNotNull(startedMs.takeIf { atStart }, goalS?.takeIf { it > 0 }?.let { startedMs + it * MS_PER_S })

    /** The next signal after [nowMs], or null when none is left or nothing runs. */
    fun nextSignalMs(
        startedMs: Long?,
        goalS: Int?,
        nowMs: Long,
        atStart: Boolean = true,
    ): Long? = startedMs?.let { start -> signalTimes(start, goalS, atStart).firstOrNull { it > nowMs } }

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

    /** 0 to 100 reps and the current value; a null option only while the reps are not set. */
    fun repsOptions(current: Int?): List<Int?> {
        val merged = ((0..MAX_REPS).toList() + listOfNotNull(current)).distinct().sorted()
        return if (current == null) listOf(null) + merged else merged
    }

    /** The set to do when the watch is to measure its pushes, else null. */
    fun setToMeasure(view: WatchView?): SetToMeasure? {
        val set = view?.current?.let(view.workout.sets::get) ?: return null
        return if (view.workout.exercises[set.ex].speed) SetToMeasure(set.id, set.reps) else null
    }

    /** The loads list of the exercise of [set], or null when it has none. */
    fun loadsOf(
        workout: SnapshotWorkout,
        set: SnapshotSet,
    ): List<Double>? = workout.exercises[set.ex].loads?.let(workout.loads::getOrNull)
}
