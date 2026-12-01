// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.workout

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant
import java.time.format.DateTimeFormatter

/*
 * Workout document of docs/api.md (`lifttracker.workout/1`), also written by the app when
 * a workout is exported to `<workout_id>.lt-workout.json`. Instants come in as UTC epoch
 * milliseconds (the storage format) and leave as ISO-8601 UTC strings.
 */

data class WorkoutDocSet(
    val id: String,
    val position: Int,
    val setType: String,
    val loadKg: Double?,
    val loadMode: String?,
    val reps: Int?,
    val repsLeft: Int?,
    val repsRight: Int?,
    val durationS: Double?,
    val distanceM: Double?,
    val rpe: Double?,
    val rir: Int?,
    val notes: String?,
    val completed: Boolean,
    val startedAt: Long?,
    val endedAt: Long?,
    val origin: String,
    val sensorConfig: String?,
)

data class WorkoutDocExercise(
    val id: String,
    val position: Int,
    val exerciseId: String,
    val exerciseName: String,
    val exerciseSource: String,
    val exerciseSourceRef: String?,
    val notes: String?,
    val sets: List<WorkoutDocSet>,
    /** Italian name of the exercise, when the writer knows it. */
    val exerciseNameIt: String? = null,
    val supersetGroup: Int? = null,
)

data class WorkoutDocRecording(
    val id: String,
    val sha256: String,
    val startedAt: Long,
    val endedAt: Long?,
)

data class WorkoutDoc(
    val id: String,
    val name: String,
    val startedAt: Long,
    val endedAt: Long?,
    val timeZone: String,
    val notes: String?,
    val source: String,
    val appVersion: String,
    val exercises: List<WorkoutDocExercise>,
    val recordings: List<WorkoutDocRecording>,
    val updatedAt: Long,
)

object WorkoutDocument {
    const val SCHEMA = "lifttracker.workout/1"

    private val pretty = Json { prettyPrint = true }

    /** File name used when a workout is exported. */
    fun fileName(workoutId: String): String = "$workoutId.lt-workout.json"

    fun instant(epochMillis: Long): String = DateTimeFormatter.ISO_INSTANT.format(Instant.ofEpochMilli(epochMillis))

    fun toJsonObject(doc: WorkoutDoc): JsonObject =
        buildJsonObject {
            put("schema", SCHEMA)
            put("id", doc.id)
            put("name", doc.name)
            put("started_at", instant(doc.startedAt))
            put("ended_at", doc.endedAt?.let(::instant))
            put("time_zone", doc.timeZone)
            put("notes", doc.notes)
            put("source", doc.source)
            put("app_version", doc.appVersion)
            put("exercises", JsonArray(doc.exercises.map(::exerciseJson)))
            put("recordings", JsonArray(doc.recordings.map(::recordingJson)))
            put("updated_at", instant(doc.updatedAt))
        }

    fun toJson(doc: WorkoutDoc): String = pretty.encodeToString(JsonObject.serializer(), toJsonObject(doc))

    /** Ids of the workouts in a `GET /api/v1/workouts` answer; throws [IllegalArgumentException] if malformed. */
    fun parseListIds(json: String): List<String> = WorkoutDocumentParser.parseListIds(json)

    /** Reads a stored workout document; throws [IllegalArgumentException] if it is malformed. */
    fun parse(json: String): WorkoutDoc = WorkoutDocumentParser.parse(json)

    private fun exerciseJson(e: WorkoutDocExercise): JsonObject =
        buildJsonObject {
            put("id", e.id)
            put("position", e.position)
            put(
                "exercise",
                buildJsonObject {
                    put("id", e.exerciseId)
                    put("name", e.exerciseName)
                    put("source", e.exerciseSource)
                    put("source_ref", e.exerciseSourceRef)
                    e.exerciseNameIt?.let { put("name_it", it) }
                },
            )
            put("notes", e.notes)
            e.supersetGroup?.let { put("superset_group", it) }
            put("sets", JsonArray(e.sets.map(::setJson)))
        }

    private fun setJson(s: WorkoutDocSet): JsonObject =
        buildJsonObject {
            put("id", s.id)
            put("position", s.position)
            put("set_type", s.setType)
            put("load_kg", s.loadKg)
            put("load_mode", s.loadMode)
            put("reps", s.reps)
            put("reps_left", s.repsLeft)
            put("reps_right", s.repsRight)
            put("rpe", s.rpe)
            put("completed", s.completed)
            put("started_at", s.startedAt?.let(::instant))
            put("ended_at", s.endedAt?.let(::instant))
            put("origin", s.origin)
            put("sensor_config", s.sensorConfig)
            // Optional fields: only when there is a value.
            s.durationS?.let { put("duration_s", it) }
            s.distanceM?.let { put("distance_m", it) }
            s.rir?.let { put("rir", it) }
            s.notes?.let { put("notes", it) }
        }

    private fun recordingJson(r: WorkoutDocRecording): JsonObject =
        buildJsonObject {
            put("id", r.id)
            put("sha256", r.sha256)
            put("started_at", instant(r.startedAt))
            put("ended_at", r.endedAt?.let(::instant))
        }
}
