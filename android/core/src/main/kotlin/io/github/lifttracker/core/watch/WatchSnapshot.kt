// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.longOrNull

/** A snapshot of `docs/watch-protocol.md`. Unknown keys are ignored. */
data class WatchSnapshot(
    /** Per watch id, the last event applied by the web app. */
    val acks: Map<String, Long>,
    val workout: SnapshotWorkout?,
    /** Per watch id, the time (Unix time, s) of the last heart rate sample stored. */
    val heartAcks: Map<String, Long> = emptyMap(),
) {
    companion object {
        /** Null when [json] is malformed or has another major version. */
        fun parse(json: String): WatchSnapshot? =
            try {
                read(Json.parseToJsonElement(json).obj())
            } catch (_: IllegalArgumentException) {
                null
            }
    }
}

data class SnapshotWorkout(
    val id: String,
    val name: String,
    val restEndMs: Long?,
    val loads: List<List<Double>>,
    val exercises: List<SnapshotExercise>,
    val sets: List<SnapshotSet>,
    /** At the end of a rest the watch also beeps (`rest_beep`). */
    val restBeep: Boolean = false,
    /** When the workout began (`started_ms`), moved forward by its pauses. */
    val startedMs: Long? = null,
    /** The web app knows the event `end` (`can_end`), so the watch may offer to finish. */
    val canEnd: Boolean = false,
    /** Id of the watch it was started on (`begun_on`); null for one started on the phone. */
    val begunOn: String? = null,
)

data class SnapshotExercise(
    val name: String,
    val weighted: Boolean,
    val loadLabel: String,
    val repsLabel: String,
    /** Index into [SnapshotWorkout.loads], or null when unknown. */
    val loads: Int?,
    /** The snapshot says the exercise has no reps (`count: false`); not set when `count` is absent. */
    val noReps: Boolean = false,
    /** The watch measures the pushes of its sets (`docs/push-speed.md`). */
    val speed: Boolean = false,
    /** Superset or circuit and the place in it, ready to show; null for an exercise on its own. */
    val group: String? = null,
    /** Its sets are held for a time: the watch starts and stops them. */
    val timed: Boolean = false,
    /** Walking, running, a machine: the watch shows the heart rate large and starts and stops the time. */
    val cardio: Boolean = false,
    /** Of a cardio exercise: the unit a distance is shown in, ready to show, and how many metres it is. */
    val distanceLabel: String? = null,
    val distanceUnitM: Double? = null,
    /** File of its icon among the exercise icons, without the extension: "back-squat", "woman/back-squat". */
    val icon: String? = null,
)

data class SnapshotSet(
    val id: String,
    val ex: Int,
    val label: String,
    val type: String,
    val target: String?,
    val load: Double?,
    val reps: Int?,
    val restS: Int,
    val done: Boolean,
    /** The planned reps are a range (`reps_follow`): the confirmed ones carry to the later sets. */
    val repsFollow: Boolean = false,
    /** Seconds to hold or to go on for, of a timed or cardio set with a goal. */
    val goalS: Int? = null,
    /** When the time of a timed or cardio set starts or started (Unix time, ms); null when it is not running. */
    val startedMs: Long? = null,
    /** A machine session is being recorded for this set (`recording`): confirming it would end it. */
    val recording: Boolean = false,
    /** Metres to cover, of a cardio set with a distance goal. */
    val goalM: Double? = null,
    /** Metres covered so far, known only while a machine is recorded for the set. */
    val distanceM: Double? = null,
)

private fun read(root: JsonObject): WatchSnapshot {
    val schema = root.text("schema")
    require(schema != null && majorOf(schema) == majorOf(WatchProtocol.SNAPSHOT_SCHEMA)) { "schema" }
    require("workout" in root) { "workout" }
    return WatchSnapshot(
        acks = numbers(root, "acks"),
        workout = root.value("workout")?.let { workout(it.obj()) },
        heartAcks = numbers(root, "heart_acks"),
    )
}

private fun numbers(
    root: JsonObject,
    key: String,
): Map<String, Long> =
    root
        .value(key)
        ?.obj()
        ?.mapValues { (_, v) -> requireNotNull((v as? JsonPrimitive)?.longOrNull) { key } }
        .orEmpty()

/** `name/1` and `name/1.2` are both `name/1`. */
internal fun majorOf(schema: String) =
    schema.substringBefore('/') to schema.substringAfter('/', "").substringBefore('.')

internal fun workout(o: JsonObject): SnapshotWorkout {
    val exercises = o.array("exercises").map { exercise(it.obj()) }
    val sets = o.array("sets").map { set(it.obj()) }
    require(sets.all { it.ex in exercises.indices }) { "ex" }
    return SnapshotWorkout(
        id = requireNotNull(o.text("id")),
        name = o.text("name").orEmpty(),
        restEndMs = o.number("rest_end_ms")?.toLong(),
        loads =
            o.value("loads")?.array()?.map { list ->
                list.array().mapNotNull { (it as? JsonPrimitive)?.doubleOrNull }
            } ?: emptyList(),
        exercises = exercises,
        sets = sets,
        restBeep = o.flag("rest_beep") ?: false,
        startedMs = o.number("started_ms")?.toLong(),
        canEnd = o.flag("can_end") ?: false,
        begunOn = o.text("begun_on"),
    )
}

/** Letters, digits and "-", with at most one "/": it names a file of the watch app. */
private val ICON_NAME = Regex("[A-Za-z0-9-]+(/[A-Za-z0-9-]+)?")

private fun exercise(o: JsonObject) =
    SnapshotExercise(
        name = requireNotNull(o.text("name")),
        weighted = o.flag("weighted") ?: true,
        loadLabel = o.text("load_label").orEmpty(),
        repsLabel = o.text("reps_label").orEmpty(),
        loads = o.number("loads")?.toInt(),
        noReps = o.flag("count") == false,
        speed = o.flag("speed") ?: false,
        group = o.text("group"),
        timed = o.flag("timed") ?: false,
        cardio = o.flag("cardio") ?: false,
        distanceLabel = o.text("distance_label"),
        distanceUnitM = o.number("distance_unit_m"),
        icon = o.text("icon")?.takeIf(ICON_NAME::matches),
    )

private fun set(o: JsonObject) =
    SnapshotSet(
        id = requireNotNull(o.text("id")),
        ex = requireNotNull(o.number("ex")).toInt(),
        label = o.text("label").orEmpty(),
        type = o.text("type") ?: "normal",
        target = o.text("target"),
        load = o.number("load"),
        reps = o.number("reps")?.toInt(),
        restS = o.number("rest_s")?.toInt() ?: 0,
        done = o.flag("done") ?: false,
        repsFollow = o.flag("reps_follow") ?: false,
        goalS = o.number("goal_s")?.toInt(),
        startedMs = o.number("started_ms")?.toLong(),
        recording = o.flag("recording") ?: false,
        goalM = o.number("goal_m"),
        distanceM = o.number("distance_m"),
    )
