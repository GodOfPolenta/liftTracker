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
    private const val REPS_FOLLOW = 1
    private const val RECORDING = 2

    /**
     * For the watch of id [watch], which holds the answer of [requestV]. [snapshot] is the one of the page as it
     * published it.
     */
    fun body(
        snapshot: String,
        watch: String,
        requestV: Long,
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
            if (v != requestV) rest.forEach { (k, value) -> put(k, value) }
        }.toString()
    }

    private fun version(rest: JsonObject): Long {
        val crc = CRC32().apply { update(rest.toString().encodeToByteArray()) }
        return (crc.value and WITHOUT_TOP_BIT).coerceAtLeast(1)
    }

    private fun workout(w: SnapshotWorkout): JsonObject =
        buildJsonObject {
            put("i", w.id)
            put("n", plain(w.name))
            put("r", w.restEndMs?.let(::seconds) ?: NONE.toLong())
            putJsonArray("l") {
                w.loads.forEach { list -> addJsonArray { list.forEach { add(thousandths(it)) } } }
            }
            putJsonArray("x") { w.exercises.forEach { add(exercise(it, w.loads.indices)) } }
            putJsonArray("s") { w.sets.forEach { add(set(it)) } }
        }

    private fun exercise(
        e: SnapshotExercise,
        lists: IntRange,
    ): JsonArray =
        buildJsonArray {
            add(plain(e.name))
            add(flags(e.weighted to WEIGHTED, e.noReps to NO_REPS, e.timed to TIMED))
            add(plain(e.loadLabel))
            add(plain(e.repsLabel))
            add(e.loads?.takeIf { it in lists } ?: NONE)
            add(plain(e.group.orEmpty()))
        }

    private fun set(s: SnapshotSet): JsonArray =
        buildJsonArray {
            add(s.id)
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
        }

    private fun flags(vararg flags: Pair<Boolean, Int>): Int = flags.sumOf { (on, bit) -> if (on) bit else 0 }

    private fun thousandths(load: Double): Long = (load * THOUSANDTHS).roundToLong()

    private fun seconds(ms: Long): Long = (ms / MS_PER_S).roundToLong()

    /** En and em dash are not in every font of these watches. */
    private fun plain(text: String): String = text.replace('\u2013', '-').replace('\u2014', '-')
}
