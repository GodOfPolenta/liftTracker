// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.workout

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.time.Instant

/** Reads the workout document of docs/api.md (the counterpart of [WorkoutDocument.toJson]). */
object WorkoutDocumentParser {
    /** Ids of the workouts in a `GET /api/v1/workouts` answer; throws [IllegalArgumentException] if malformed. */
    fun parseListIds(json: String): List<String> =
        parse {
            Json
                .parseToJsonElement(json)
                .jsonObject
                .getValue("workouts")
                .jsonArray
                .map {
                    it.jsonObject
                        .getValue("id")
                        .jsonPrimitive.content
                }
        }

    /** Reads a stored workout document; throws [IllegalArgumentException] if it is malformed. */
    fun parse(json: String): WorkoutDoc =
        parse {
            val o = Json.parseToJsonElement(json).jsonObject
            val started = o.instantOf("started_at") ?: error("started_at")
            WorkoutDoc(
                id = o.str("id") ?: error("id"),
                name = o.str("name").orEmpty(),
                startedAt = started,
                endedAt = o.instantOf("ended_at"),
                timeZone = o.str("time_zone") ?: "UTC",
                notes = o.str("notes"),
                source = o.str("source") ?: "app",
                appVersion = o.str("app_version").orEmpty(),
                exercises = (o["exercises"] as? JsonArray).orEmpty().map { parseExercise(it.jsonObject) },
                recordings = emptyList(),
                updatedAt = o.instantOf("updated_at") ?: started,
            )
        }

    private fun <T> parse(block: () -> T): T =
        try {
            block()
        } catch (e: kotlinx.serialization.SerializationException) {
            throw IllegalArgumentException("Malformed workout JSON", e)
        } catch (e: IllegalStateException) {
            throw IllegalArgumentException("Malformed workout JSON", e)
        } catch (e: NoSuchElementException) {
            throw IllegalArgumentException("Malformed workout JSON", e)
        } catch (e: java.time.DateTimeException) {
            throw IllegalArgumentException("Malformed workout JSON", e)
        }

    private fun parseExercise(o: JsonObject): WorkoutDocExercise {
        val ref = o.getValue("exercise").jsonObject
        return WorkoutDocExercise(
            id = o.str("id") ?: error("exercise id"),
            position = o.num("position")?.toInt() ?: 0,
            exerciseId = ref.str("id") ?: error("exercise.id"),
            exerciseName = ref.str("name").orEmpty(),
            exerciseSource = ref.str("source") ?: "custom",
            exerciseSourceRef = ref.str("source_ref"),
            notes = o.str("notes"),
            sets = (o["sets"] as? JsonArray).orEmpty().map { parseSet(it.jsonObject) },
            exerciseNameIt = ref.str("name_it"),
            supersetGroup = o["superset_group"]?.prim()?.intOrNull,
        )
    }

    private fun parseSet(o: JsonObject) =
        WorkoutDocSet(
            id = o.str("id") ?: error("set id"),
            position = o.num("position")?.toInt() ?: 0,
            setType = o.str("set_type") ?: "normal",
            loadKg = o.num("load_kg"),
            loadMode = o.str("load_mode"),
            reps = o.num("reps")?.toInt(),
            repsLeft = o.num("reps_left")?.toInt(),
            repsRight = o.num("reps_right")?.toInt(),
            durationS = o.num("duration_s"),
            distanceM = o.num("distance_m"),
            rpe = o.num("rpe"),
            rir = o.num("rir")?.toInt(),
            notes = o.str("notes"),
            completed = o["completed"]?.prim()?.booleanOrNull ?: true,
            startedAt = o.instantOf("started_at"),
            endedAt = o.instantOf("ended_at"),
            origin = o.str("origin") ?: "manual",
            sensorConfig = o.str("sensor_config"),
        )

    private fun kotlinx.serialization.json.JsonElement.prim(): JsonPrimitive? = this as? JsonPrimitive

    private fun JsonObject.str(key: String): String? = get(key)?.prim()?.takeIf { it.isString }?.contentOrNull

    private fun JsonObject.num(key: String): Double? = get(key)?.prim()?.doubleOrNull

    private fun JsonObject.instantOf(key: String): Long? = str(key)?.let { Instant.parse(it).toEpochMilli() }
}
