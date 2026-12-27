// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.data

import io.github.lifttracker.app.db.ExerciseDao
import io.github.lifttracker.app.db.ExerciseEntity
import io.github.lifttracker.app.db.RecordingDao
import io.github.lifttracker.app.db.RecordingEntity
import io.github.lifttracker.app.db.WorkoutDao
import io.github.lifttracker.app.db.WorkoutEntity
import io.github.lifttracker.app.db.WorkoutExerciseEntity
import io.github.lifttracker.app.db.WorkoutSetEntity
import io.github.lifttracker.app.db.WorkoutSummary
import io.github.lifttracker.core.id.UuidV7
import io.github.lifttracker.core.workout.WorkoutDoc
import io.github.lifttracker.core.workout.WorkoutDocExercise
import io.github.lifttracker.core.workout.WorkoutDocRecording
import io.github.lifttracker.core.workout.WorkoutDocSet
import io.github.lifttracker.core.workout.WorkoutDocument
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import java.time.ZoneId

/** A workout ready to be shared: the document and the recording files it refers to. */
data class WorkoutExport(
    val workoutId: String,
    val json: String,
    val recordingPaths: List<String>,
    /** The `updated_at` of the document, epoch milliseconds. */
    val updatedAt: Long,
)

/** Workout logging on top of the Room DAOs. */
@Suppress("TooManyFunctions")
class WorkoutRepository(
    private val workoutDao: WorkoutDao,
    private val exerciseDao: ExerciseDao,
    private val recordingDao: RecordingDao,
    private val appVersion: String,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    fun activeWorkout(userId: String): Flow<WorkoutEntity?> = workoutDao.observeActive(userId)

    fun history(userId: String): Flow<List<WorkoutSummary>> = workoutDao.observeHistory(userId)

    /** Whether the app's own database holds any workout. */
    fun hasWorkouts(): Flow<Boolean> = workoutDao.observeCount().map { it > 0 }

    fun exercises(workoutId: String): Flow<List<WorkoutExerciseEntity>> = workoutDao.observeExercises(workoutId)

    fun sets(workoutId: String): Flow<List<WorkoutSetEntity>> = workoutDao.observeSets(workoutId)

    fun catalog(userId: String): Flow<List<ExerciseEntity>> = exerciseDao.observeForUser(userId)

    fun exercisesById(ids: List<String>): Flow<List<ExerciseEntity>> = exerciseDao.observeMany(ids)

    suspend fun startWorkout(
        userId: String,
        name: String,
    ): WorkoutEntity {
        val now = clock()
        val workout =
            WorkoutEntity(
                id = UuidV7.generate(now),
                userId = userId,
                routineId = null,
                routineRevisionId = null,
                programDayId = null,
                name = name,
                startedAt = now,
                endedAt = null,
                timeZone = ZoneId.systemDefault().id,
                notes = null,
                source = "app",
                plannedDurationS = null,
                createdAt = now,
                updatedAt = now,
            )
        workoutDao.insert(workout)
        return workout
    }

    suspend fun finishWorkout(workoutId: String) {
        val workout = workoutDao.get(workoutId) ?: return
        val now = clock()
        workoutDao.update(workout.copy(endedAt = now, updatedAt = now))
    }

    suspend fun createCustomExercise(
        userId: String,
        name: String,
    ): ExerciseEntity {
        val now = clock()
        val trimmed = name.trim()
        val exercise =
            ExerciseEntity(
                id = UuidV7.generate(now),
                userId = userId,
                source = "custom",
                sourceRef = null,
                nameEn = trimmed,
                nameIt = trimmed,
                equipmentKinds = "[]",
                primaryMuscles = "[]",
                secondaryMuscles = "[]",
                category = null,
                mechanic = null,
                force = null,
                trackingType = "weight_reps",
                unilateral = false,
                defaultLoadMode = "total",
                vbtCapable = false,
                instructionsEn = null,
                instructionsIt = null,
                mediaRef = null,
                archived = false,
                createdAt = now,
                updatedAt = now,
            )
        exerciseDao.insert(exercise)
        return exercise
    }

    /** Appends the exercise to the workout, or reuses the last one when it is the same exercise. */
    suspend fun selectExercise(
        workoutId: String,
        exerciseId: String,
    ): WorkoutExerciseEntity {
        val existing = workoutDao.exercises(workoutId)
        existing.lastOrNull()?.takeIf { it.exerciseId == exerciseId }?.let { return it }
        val now = clock()
        val entity =
            WorkoutExerciseEntity(
                id = UuidV7.generate(now),
                workoutId = workoutId,
                exerciseId = exerciseId,
                position = (existing.maxOfOrNull { it.position } ?: 0) + 1,
                plannedKey = null,
                supersetGroup = null,
                notes = null,
                createdAt = now,
                updatedAt = now,
            )
        workoutDao.insertExercise(entity)
        return entity
    }

    suspend fun startSet(
        workoutExerciseId: String,
        sensorConfig: String?,
    ): WorkoutSetEntity {
        val now = clock()
        val set =
            WorkoutSetEntity(
                id = UuidV7.generate(now),
                workoutExerciseId = workoutExerciseId,
                position = workoutDao.maxSetPosition(workoutExerciseId) + 1,
                setType = "normal",
                loadKg = null,
                loadMode = null,
                reps = null,
                repsLeft = null,
                repsRight = null,
                durationS = null,
                distanceM = null,
                rpe = null,
                rir = null,
                notes = null,
                completed = false,
                startedAt = now,
                endedAt = null,
                planned = null,
                restPlannedS = null,
                origin = "manual",
                sensorConfig = sensorConfig,
                createdAt = now,
                updatedAt = now,
            )
        workoutDao.insertSet(set)
        return set
    }

    suspend fun endSet(setId: String): WorkoutSetEntity? {
        val set = workoutDao.getSet(setId) ?: return null
        val now = clock()
        val ended = set.copy(endedAt = now, completed = true, updatedAt = now)
        workoutDao.updateSet(ended)
        return ended
    }

    /** Edits the optional fields of a set; the load mode is the exercise default when a load is given. */
    suspend fun updateSet(
        setId: String,
        reps: Int?,
        loadKg: Double?,
        setType: String,
        defaultLoadMode: String,
    ) {
        val set = workoutDao.getSet(setId) ?: return
        workoutDao.updateSet(
            set.copy(
                reps = reps,
                loadKg = loadKg,
                loadMode = if (loadKg != null) defaultLoadMode else null,
                setType = setType,
                updatedAt = clock(),
            ),
        )
    }

    suspend fun deleteSet(setId: String) = workoutDao.softDeleteSet(setId, clock())

    suspend fun recordingsOf(workoutId: String): List<RecordingEntity> = recordingDao.forWorkout(workoutId)

    suspend fun recordingById(id: String): RecordingEntity? = recordingDao.byId(id)

    /** The workout document; [sha256Overrides] (recording id to hash) replaces the stored hash of a recording. */
    suspend fun export(
        workoutId: String,
        sha256Overrides: Map<String, String> = emptyMap(),
    ): WorkoutExport? {
        val workout = workoutDao.get(workoutId) ?: return null
        val exercises = workoutDao.exercises(workoutId)
        val allSets = workoutDao.sets(workoutId)
        val sets = allSets.groupBy { it.workoutExerciseId }
        val catalog = exerciseDao.getMany(exercises.map { it.exerciseId }.distinct()).associateBy { it.id }
        val recordings = recordingDao.forWorkout(workoutId)
        val updatedAt =
            (listOf(workout.updatedAt) + exercises.map { it.updatedAt } + allSets.map { it.updatedAt }).max()
        val doc =
            WorkoutDoc(
                id = workout.id,
                name = workout.name,
                startedAt = workout.startedAt,
                endedAt = workout.endedAt,
                timeZone = workout.timeZone,
                notes = workout.notes,
                source = workout.source,
                appVersion = appVersion,
                exercises =
                    exercises.map { e ->
                        val ex = catalog[e.exerciseId]
                        WorkoutDocExercise(
                            id = e.id,
                            position = e.position,
                            exerciseId = e.exerciseId,
                            exerciseName = ex?.nameEn.orEmpty(),
                            exerciseSource = ex?.source ?: "custom",
                            exerciseSourceRef = ex?.sourceRef,
                            notes = e.notes,
                            sets = sets[e.id].orEmpty().map { it.toDoc() },
                        )
                    },
                recordings = recordings.map { it.toDoc(sha256Overrides[it.id]) },
                updatedAt = updatedAt,
            )
        return WorkoutExport(workoutId, WorkoutDocument.toJson(doc), recordings.map { it.uri }, updatedAt)
    }
}

private fun WorkoutSetEntity.toDoc() =
    WorkoutDocSet(
        id = id,
        position = position,
        setType = setType,
        loadKg = loadKg,
        loadMode = loadMode,
        reps = reps,
        repsLeft = repsLeft,
        repsRight = repsRight,
        durationS = durationS,
        distanceM = distanceM,
        rpe = rpe,
        rir = rir,
        notes = notes,
        completed = completed,
        startedAt = startedAt,
        endedAt = endedAt,
        origin = origin,
        sensorConfig = sensorConfig,
    )

private fun RecordingEntity.toDoc(sha256Override: String?) =
    WorkoutDocRecording(id, sha256Override ?: sha256, startedAt, endedAt)
