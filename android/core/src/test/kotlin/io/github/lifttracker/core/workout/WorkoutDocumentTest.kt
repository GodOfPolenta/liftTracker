// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.workout

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class WorkoutDocumentTest {
    private fun set(
        id: String,
        reps: Int?,
        load: Double?,
    ) = WorkoutDocSet(
        id = id,
        position = 1,
        setType = "normal",
        loadKg = load,
        loadMode = if (load != null) "total" else null,
        reps = reps,
        repsLeft = null,
        repsRight = null,
        durationS = null,
        distanceM = null,
        rpe = null,
        rir = null,
        notes = null,
        completed = true,
        startedAt = 1_764_612_302_000,
        endedAt = 1_764_612_331_000,
        origin = "manual",
        sensorConfig = "wrist",
    )

    private val doc =
        WorkoutDoc(
            id = "w1",
            name = "Workout 2025-12-01",
            startedAt = 1_764_612_131_000,
            endedAt = null,
            timeZone = "Europe/Rome",
            notes = null,
            source = "app",
            appVersion = "0.0.1",
            exercises =
                listOf(
                    WorkoutDocExercise(
                        id = "we1",
                        position = 1,
                        exerciseId = "ex1",
                        exerciseName = "Bench press",
                        exerciseSource = "custom",
                        exerciseSourceRef = null,
                        notes = null,
                        sets = listOf(set("s1", 8, 60.0), set("s2", null, null)),
                    ),
                ),
            recordings = listOf(WorkoutDocRecording("r1", "abc", 1_764_612_100_000, 1_764_612_900_000)),
            updatedAt = 1_764_612_941_000,
        )

    @Test
    fun `writes the schema, snake_case keys and ISO instants`() {
        val json = Json.parseToJsonElement(WorkoutDocument.toJson(doc)).jsonObject
        assertEquals("lifttracker.workout/1", json["schema"]!!.jsonPrimitive.content)
        assertEquals("2025-12-01T18:02:11Z", json["started_at"]!!.jsonPrimitive.content)
        assertEquals(JsonNull, json["ended_at"])
        assertEquals("Europe/Rome", json["time_zone"]!!.jsonPrimitive.content)
        assertEquals("0.0.1", json["app_version"]!!.jsonPrimitive.content)
        val rec = json["recordings"]!!.jsonArray.single().jsonObject
        assertEquals("abc", rec["sha256"]!!.jsonPrimitive.content)
    }

    @Test
    fun `embeds the exercise by value and keeps null reps and load`() {
        val json = Json.parseToJsonElement(WorkoutDocument.toJson(doc)).jsonObject
        val ex = json["exercises"]!!.jsonArray.single().jsonObject
        val exercise = ex["exercise"]!!.jsonObject
        assertEquals("Bench press", exercise["name"]!!.jsonPrimitive.content)
        assertEquals("custom", exercise["source"]!!.jsonPrimitive.content)
        assertEquals(JsonNull, exercise["source_ref"])
        val sets = ex["sets"]!!.jsonArray.map { it.jsonObject }
        assertEquals(60.0, sets[0]["load_kg"]!!.jsonPrimitive.content.toDouble())
        assertEquals("total", sets[0]["load_mode"]!!.jsonPrimitive.content)
        assertEquals(JsonNull, sets[1]["reps"])
        assertEquals(JsonNull, sets[1]["load_kg"])
        assertEquals(JsonNull, sets[1]["load_mode"])
        assertTrue(sets[1]["completed"]!!.jsonPrimitive.content.toBoolean())
        assertFalse(sets[0].containsKey("duration_s"))
    }

    @Test
    fun `file name uses the workout id`() {
        assertEquals("w1.lt-workout.json", WorkoutDocument.fileName("w1"))
    }

    @Test
    fun `parse reads back what toJson wrote`() {
        val doc =
            WorkoutDoc(
                id = "w1",
                name = "Push",
                startedAt = 1_700_000_000_000,
                endedAt = 1_700_003_600_000,
                timeZone = "Europe/Rome",
                notes = null,
                source = "import",
                appVersion = "0.0.1",
                exercises =
                    listOf(
                        WorkoutDocExercise(
                            id = "e1",
                            position = 1,
                            exerciseId = "x1",
                            exerciseName = "Bench press",
                            exerciseSource = "builtin",
                            exerciseSourceRef = "Bench_Press",
                            notes = null,
                            sets = listOf(set("s1", 8, 60.0), set("s2", null, null)),
                            exerciseNameIt = "Panca",
                            supersetGroup = 1,
                        ),
                    ),
                recordings = emptyList(),
                updatedAt = 1_700_003_601_000,
            )
        val parsed = WorkoutDocument.parse(WorkoutDocument.toJson(doc))
        assertEquals(doc, parsed)
        assertEquals(listOf("a", "b"), WorkoutDocument.parseListIds("""{"workouts":[{"id":"a"},{"id":"b"}]}"""))
    }
}
