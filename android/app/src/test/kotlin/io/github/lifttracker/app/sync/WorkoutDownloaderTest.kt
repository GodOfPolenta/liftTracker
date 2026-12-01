// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.sync

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private fun workoutJson(
    id: String,
    source: String = "import",
) = """
    {"schema":"lifttracker.workout/1","id":"$id","name":"Push","started_at":"2026-01-05T10:00:00Z",
     "ended_at":"2026-01-05T11:00:00Z","time_zone":"Europe/Rome","notes":null,"source":"$source",
     "exercises":[
      {"id":"we1","position":1,"superset_group":2,"notes":"slow",
       "exercise":{"id":"ex-builtin","name":"Bench Press","name_it":"Panca piana","source":"builtin","source_ref":"Barbell_Bench_Press"},
       "sets":[{"id":"s1","position":1,"set_type":"warmup","load_kg":40.0,"load_mode":"per_hand","reps":10,
                "rpe":7.5,"rir":2,"notes":"n","completed":true,"started_at":"2026-01-05T10:05:00Z",
                "ended_at":"2026-01-05T10:06:00Z","origin":"manual","sensor_config":"wrist"}]},
      {"id":"we2","position":2,
       "exercise":{"id":"ex-custom","name":"Pull-up","source":"custom","source_ref":null},
       "sets":[{"id":"s2","position":1,"set_type":"normal","load_kg":null,"load_mode":null,"reps":8,"completed":true}]},
      {"id":"we3","position":3,
       "exercise":{"id":"ex-plank","name":"Plank","source":"custom","source_ref":null},
       "sets":[{"id":"s3","position":1,"set_type":"normal","duration_s":60.0,"completed":true}]},
      {"id":"we4","position":4,
       "exercise":{"id":"ex-run","name":"Run","source":"custom","source_ref":null},
       "sets":[{"id":"s4","position":1,"set_type":"normal","distance_m":1000.0,"duration_s":300.0,"completed":true}]}
     ],
     "recordings":[],"updated_at":"2026-01-05T11:00:01Z"}
    """.trimIndent()

private class FakeStore(
    val workouts: MutableSet<String> = mutableSetOf(),
    val exercises: MutableSet<String> = mutableSetOf(),
) : HistoryStore {
    val inserted = mutableListOf<ImportedWorkout>()

    override suspend fun hasWorkout(id: String) = id in workouts

    override suspend fun existingExerciseIds(ids: List<String>) = ids.filter { it in exercises }.toSet()

    override suspend fun insert(imported: ImportedWorkout) {
        inserted += imported
        workouts += imported.workout.id
    }
}

private class FakeApi(
    private val docs: Map<String, String>,
) : ServerApi() {
    val fetched = mutableListOf<String>()

    override suspend fun listWorkouts(config: ServerConfig) =
        HttpResult(200, """{"workouts":[${docs.keys.joinToString(",") { """{"id":"$it"}""" }}]}""")

    override suspend fun getWorkout(
        config: ServerConfig,
        workoutId: String,
    ): HttpResult {
        fetched += workoutId
        return docs[workoutId]?.let { HttpResult(200, it) } ?: HttpResult(404)
    }
}

class WorkoutDownloaderTest {
    private val config = ServerConfig("http://x", "t")

    private fun downloader(
        store: FakeStore,
        api: FakeApi,
        marked: MutableMap<String, Long> = mutableMapOf(),
    ) = WorkoutDownloader(store, { config }, { id, at -> marked[id] = at }, api)

    @Test
    fun mapsWorkoutExercisesAndSets() =
        runBlocking {
            val store = FakeStore()
            val marked = mutableMapOf<String, Long>()
            val result = downloader(store, FakeApi(mapOf("w1" to workoutJson("w1"))), marked).download("user-1")
            assertEquals(DownloadResult.Done(DownloadSummary(1, 0, 0)), result)
            val w = store.inserted.single()
            assertEquals("user-1", w.workout.userId)
            assertEquals("import", w.workout.source)
            assertEquals(4, w.exercises.size)
            assertEquals(2, w.exercises[0].supersetGroup)
            assertEquals("slow", w.exercises[0].notes)
            val s1 = w.sets.first { it.id == "s1" }
            assertEquals("warmup", s1.setType)
            assertEquals(40.0, s1.loadKg)
            assertEquals("per_hand", s1.loadMode)
            assertEquals(7.5, s1.rpe)
            assertEquals(2, s1.rir)
            assertEquals("wrist", s1.sensorConfig)
            assertTrue(marked.containsKey("w1"))
        }

    @Test
    fun createsBuiltinAndCustomExercises() =
        runBlocking {
            val store = FakeStore()
            downloader(store, FakeApi(mapOf("w1" to workoutJson("w1")))).download("user-1")
            val byId =
                store.inserted
                    .single()
                    .newExercises
                    .associateBy { it.id }
            val builtin = byId.getValue("ex-builtin")
            assertNull(builtin.userId)
            assertEquals("builtin", builtin.source)
            assertEquals("Barbell_Bench_Press", builtin.sourceRef)
            assertEquals("Panca piana", builtin.nameIt)
            assertEquals("weight_reps", builtin.trackingType)
            assertEquals("per_hand", builtin.defaultLoadMode)
            val custom = byId.getValue("ex-custom")
            assertEquals("user-1", custom.userId)
            assertEquals("Pull-up", custom.nameIt)
            assertEquals("reps_only", custom.trackingType)
            assertEquals("total", custom.defaultLoadMode)
        }

    @Test
    fun bodyweightSetKeepsNullLoad() =
        runBlocking {
            val store = FakeStore()
            downloader(store, FakeApi(mapOf("w1" to workoutJson("w1")))).download("user-1")
            val s =
                store.inserted
                    .single()
                    .sets
                    .first { it.id == "s2" }
            assertNull(s.loadKg)
            assertNull(s.loadMode)
            assertEquals(8, s.reps)
        }

    @Test
    fun durationAndDistanceSets() =
        runBlocking {
            val store = FakeStore()
            downloader(store, FakeApi(mapOf("w1" to workoutJson("w1")))).download("user-1")
            val w = store.inserted.single()
            assertEquals(60.0, w.sets.first { it.id == "s3" }.durationS)
            assertEquals(1000.0, w.sets.first { it.id == "s4" }.distanceM)
            val byId = w.newExercises.associateBy { it.id }
            assertEquals("duration", byId.getValue("ex-plank").trackingType)
            assertEquals("distance", byId.getValue("ex-run").trackingType)
        }

    @Test
    fun skipsPresentWorkoutsAndKnownExercises() =
        runBlocking {
            val store = FakeStore(workouts = mutableSetOf("w1"), exercises = mutableSetOf("ex-builtin"))
            val api = FakeApi(mapOf("w1" to workoutJson("w1"), "w2" to workoutJson("w2"), "w3" to "not json"))
            val result = downloader(store, api).download("user-1")
            assertEquals(DownloadResult.Done(DownloadSummary(1, 1, 1)), result)
            assertEquals(listOf("w2", "w3"), api.fetched)
            assertTrue(
                store.inserted
                    .single()
                    .newExercises
                    .none { it.id == "ex-builtin" },
            )
        }
}
