// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.sync

import androidx.room.withTransaction
import io.github.lifttracker.app.db.LiftTrackerDatabase

/** [HistoryStore] on Room. Nothing here enqueues an upload. */
class RoomHistoryStore(
    private val db: LiftTrackerDatabase,
) : HistoryStore {
    override suspend fun hasWorkout(id: String): Boolean = db.workoutDao().countById(id) > 0

    override suspend fun existingExerciseIds(ids: List<String>): Set<String> =
        if (ids.isEmpty()) {
            emptySet()
        } else {
            db
                .exerciseDao()
                .getMany(ids)
                .map { it.id }
                .toSet()
        }

    override suspend fun insert(imported: ImportedWorkout) {
        db.withTransaction {
            val exercises = db.exerciseDao()
            val workouts = db.workoutDao()
            imported.newExercises.forEach { exercises.insert(it) }
            workouts.insert(imported.workout)
            imported.exercises.forEach { workouts.insertExercise(it) }
            imported.sets.forEach { workouts.insertSet(it) }
        }
    }
}
