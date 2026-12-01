// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.sync

import io.github.lifttracker.app.db.ExerciseEntity
import io.github.lifttracker.app.db.WorkoutEntity
import io.github.lifttracker.app.db.WorkoutExerciseEntity
import io.github.lifttracker.app.db.WorkoutSetEntity
import io.github.lifttracker.core.model.ExerciseSource
import io.github.lifttracker.core.model.LoadMode
import io.github.lifttracker.core.model.SetOrigin
import io.github.lifttracker.core.model.SetType
import io.github.lifttracker.core.model.TrackingType
import io.github.lifttracker.core.model.WorkoutSource
import io.github.lifttracker.core.workout.WorkoutDoc
import io.github.lifttracker.core.workout.WorkoutDocExercise
import io.github.lifttracker.core.workout.WorkoutDocSet

/** A downloaded workout turned into rows, ready to be inserted in one transaction. */
data class ImportedWorkout(
    val workout: WorkoutEntity,
    /** Exercises the device did not have, built from the references embedded in the document. */
    val newExercises: List<ExerciseEntity>,
    val exercises: List<WorkoutExerciseEntity>,
    val sets: List<WorkoutSetEntity>,
)

/** Pure mapping of a workout document (docs/api.md) to Room rows. No Android, no I/O. */
object WorkoutImport {
    fun map(
        doc: WorkoutDoc,
        userId: String,
        knownExerciseIds: Set<String>,
    ): ImportedWorkout {
        val at = doc.updatedAt
        val workout =
            WorkoutEntity(
                id = doc.id,
                userId = userId,
                routineId = null,
                routineRevisionId = null,
                programDayId = null,
                name = doc.name,
                startedAt = doc.startedAt,
                // A workout without an end would show up as the active one; history needs it finished.
                endedAt = doc.endedAt ?: doc.startedAt,
                timeZone = doc.timeZone,
                notes = doc.notes,
                source = knownKey<WorkoutSource>(doc.source) ?: WorkoutSource.APP.key,
                plannedDurationS = null,
                createdAt = at,
                updatedAt = at,
            )
        val newExercises =
            doc.exercises
                .filter { it.exerciseId !in knownExerciseIds }
                .groupBy { it.exerciseId }
                .map { (_, uses) -> newExercise(uses, userId, at) }
        val exercises =
            doc.exercises.map { e ->
                WorkoutExerciseEntity(
                    id = e.id,
                    workoutId = doc.id,
                    exerciseId = e.exerciseId,
                    position = e.position,
                    plannedKey = null,
                    supersetGroup = e.supersetGroup,
                    notes = e.notes,
                    createdAt = at,
                    updatedAt = at,
                )
            }
        val sets = doc.exercises.flatMap { e -> e.sets.map { it.toEntity(e.id, at) } }
        return ImportedWorkout(workout, newExercises, exercises, sets)
    }

    /** The exercise row for an unknown reference; [uses] are all its appearances in the document. */
    private fun newExercise(
        uses: List<WorkoutDocExercise>,
        userId: String,
        at: Long,
    ): ExerciseEntity {
        val ref = uses.first()
        val sets = uses.flatMap { it.sets }
        val builtin = ref.exerciseSource == ExerciseSource.BUILTIN.key
        return ExerciseEntity(
            id = ref.exerciseId,
            userId = if (builtin) null else userId,
            source = if (builtin) ExerciseSource.BUILTIN.key else ExerciseSource.CUSTOM.key,
            sourceRef = ref.exerciseSourceRef,
            nameEn = ref.exerciseName,
            nameIt = ref.exerciseNameIt ?: ref.exerciseName,
            equipmentKinds = "[]",
            primaryMuscles = "[]",
            secondaryMuscles = "[]",
            category = null,
            mechanic = null,
            force = null,
            trackingType = inferTracking(sets).key,
            unilateral = false,
            defaultLoadMode = knownKey<LoadMode>(sets.firstOrNull()?.loadMode) ?: LoadMode.TOTAL.key,
            vbtCapable = false,
            instructionsEn = null,
            instructionsIt = null,
            mediaRef = null,
            archived = false,
            createdAt = at,
            updatedAt = at,
        )
    }

    fun inferTracking(sets: List<WorkoutDocSet>): TrackingType {
        val weighted = sets.any { it.loadKg != null }
        return when {
            sets.any { it.reps != null } -> if (weighted) TrackingType.WEIGHT_REPS else TrackingType.REPS_ONLY
            sets.any { it.distanceM != null } -> if (weighted) TrackingType.WEIGHT_DISTANCE else TrackingType.DISTANCE
            sets.any { it.durationS != null } -> if (weighted) TrackingType.WEIGHT_DURATION else TrackingType.DURATION
            else -> TrackingType.WEIGHT_REPS
        }
    }

    private fun WorkoutDocSet.toEntity(
        workoutExerciseId: String,
        at: Long,
    ) = WorkoutSetEntity(
        id = id,
        workoutExerciseId = workoutExerciseId,
        position = position,
        setType = knownKey<SetType>(setType) ?: SetType.NORMAL.key,
        loadKg = loadKg,
        loadMode = knownKey<LoadMode>(loadMode),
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
        planned = null,
        restPlannedS = null,
        origin = knownKey<SetOrigin>(origin) ?: SetOrigin.MANUAL.key,
        sensorConfig = sensorConfig,
        createdAt = at,
        updatedAt = at,
    )

    private inline fun <reified E> knownKey(
        key: String?,
    ): String? where E : Enum<E>, E : io.github.lifttracker.core.model.StoredEnum =
        enumValues<E>().firstOrNull { it.key == key }?.key
}
