// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

import io.github.lifttracker.core.watch.SnapshotExercise
import io.github.lifttracker.core.watch.SnapshotSet
import io.github.lifttracker.core.watch.SnapshotWorkout
import io.github.lifttracker.core.watch.WatchSnapshot
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonArray
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import java.util.zip.CRC32
import kotlin.math.roundToLong

/** The body of an answer of `docs/garmin.md`. */
object GarminAnswer {
    private const val NONE = -1
    private const val THOUSANDTHS = 1_000.0
    private const val MS_PER_S = 1_000.0
    private const val WITHOUT_TOP_BIT = 0x7fff_ffffL

    private const val WEIGHTED = 1
    private const val NO_REPS = 2
    private const val TIMED = 4
    private const val CARDIO = 8
    private const val REPS_FOLLOW = 1
    private const val RECORDING = 2

    /**
     * For the watch of id [watch], which holds the answer of [requestV]. [snapshot] is the one of the page as it
     * published it. [listReceived] and [missing] are `r` and `g` of the request; [routines] are those of the page.
     */
    fun body(
        snapshot: String,
        watch: String,
        requestV: Long,
        listReceived: String? = null,
        missing: Long? = null,
        routines: GarminRoutines? = null,
    ): String {
        val parsed = WatchSnapshot.parse(snapshot)
        val rest =
            buildJsonObject {
                put("a", parsed?.acks?.get(watch) ?: 0L)
                put("h", parsed?.heartAcks?.get(watch) ?: 0L)
                parsed?.workout?.let { putJsonObject("w") { workout(it).forEach { (k, v) -> put(k, v) } } }
            }
        val v = version(rest)
        return buildJsonObject {
            put("v", v)
            // Beside `v`, not counted in it: only for a watch that knows routines, and between workouts.
            if (routines != null && listReceived != null && parsed?.workout == null) {
                if (routines.made != listReceived) put("r", routines.list)
                routines.routines[missing]?.let { routine ->
                    putJsonArray("g") {
                        add(missing)
                        add(routine)
                    }
                }
            }
            if (v != requestV) rest.forEach { (k, value) -> put(k, value) }
        }.toString()
    }

    /** The `v` of an answer, and the number of a routine. */
    internal fun version(rest: JsonObject): Long {
        val crc = CRC32().apply { update(rest.toString().encodeToByteArray()) }
        return (crc.value and WITHOUT_TOP_BIT).coerceAtLeast(1)
    }

    private fun workout(w: SnapshotWorkout): JsonObject =
        buildJsonObject {
            val plan = plan(w)
            put("i", w.id)
            put("n", plan.getValue("n"))
            put("r", w.restEndMs?.let(::seconds) ?: NONE.toLong())
            plan.forEach { (key, value) -> if (key != "n") put(key, value) }
            w.startedMs?.let { put("b", seconds(it)) }
            if (w.canEnd) put("e", 1)
        }

    /** `n`, `l`, `x` and `s` of a workout or of a routine; [setIds] are those of the sets, in their order. */
    internal fun plan(
        w: SnapshotWorkout,
        setIds: List<String> = w.sets.map { it.id },
    ): JsonObject =
        buildJsonObject {
            put("n", plain(w.name))
            putJsonArray("l") {
                w.loads.forEach { list -> addJsonArray { list.forEach { add(thousandths(it)) } } }
            }
            putJsonArray("x") { w.exercises.forEach { add(exercise(it, w.loads.indices)) } }
            putJsonArray("s") {
                w.sets.forEachIndexed { index, set ->
                    add(set(set, setIds[index], cardio = w.exercises[set.ex].cardio))
                }
            }
        }

    private fun exercise(
        e: SnapshotExercise,
        lists: IntRange,
    ): JsonArray =
        buildJsonArray {
            add(plain(e.name))
            add(flags(e.weighted to WEIGHTED, e.noReps to NO_REPS, e.timed to TIMED, e.cardio to CARDIO))
            add(plain(e.loadLabel))
            add(plain(e.repsLabel))
            add(e.loads?.takeIf { it in lists } ?: NONE)
            add(plain(e.group.orEmpty()))
            // Only for cardio, so that the rows of the others stay as they were.
            if (e.cardio) {
                add(plain(e.distanceLabel.orEmpty()))
                add(e.distanceUnitM?.roundToLong() ?: NONE.toLong())
            }
        }

    private fun set(
        s: SnapshotSet,
        id: String,
        cardio: Boolean,
    ): JsonArray =
        buildJsonArray {
            add(id)
            add(s.ex)
            add(plain(s.label))
            add(plain(s.type))
            add(plain(s.target.orEmpty()))
            add(s.load?.let(::thousandths) ?: NONE.toLong())
            add(s.reps ?: NONE)
            add(s.restS)
            add(if (s.done) 1 else 0)
            add(flags(s.repsFollow to REPS_FOLLOW, s.recording to RECORDING))
            add(s.goalS ?: NONE)
            add(s.startedMs?.let(::seconds) ?: NONE.toLong())
            if (cardio) {
                add(s.goalM?.roundToLong() ?: NONE.toLong())
                add(s.distanceM?.roundToLong() ?: NONE.toLong())
            }
        }

    private fun flags(vararg flags: Pair<Boolean, Int>): Int = flags.sumOf { (on, bit) -> if (on) bit else 0 }

    private fun thousandths(load: Double): Long = (load * THOUSANDTHS).roundToLong()

    private fun seconds(ms: Long): Long = (ms / MS_PER_S).roundToLong()

    /** En and em dash are not in every font of these watches. */
    internal fun plain(text: String): String = text.replace('\u2013', '-').replace('\u2014', '-')
}
