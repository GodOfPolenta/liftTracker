// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.db

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

/** One row of the workout history. */
data class WorkoutSummary(
    val id: String,
    val name: String,
    @ColumnInfo(name = "started_at") val startedAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "exercise_count") val exerciseCount: Int,
    @ColumnInfo(name = "set_count") val setCount: Int,
    @ColumnInfo(name = "recording_count") val recordingCount: Int,
)

@Suppress("TooManyFunctions")
@Dao
interface WorkoutDao {
    @Insert
    suspend fun insert(workout: WorkoutEntity)

    /** Rows with this id, deleted or not: the primary key is taken either way. */
    @Query("SELECT COUNT(*) FROM workout WHERE id = :id")
    suspend fun countById(id: String): Int

    @Update
    suspend fun update(workout: WorkoutEntity)

    @Query("SELECT * FROM workout WHERE id = :id AND deleted_at IS NULL")
    suspend fun get(id: String): WorkoutEntity?

    @Query(
        "SELECT * FROM workout WHERE user_id = :userId AND ended_at IS NULL AND deleted_at IS NULL " +
            "ORDER BY started_at DESC LIMIT 1",
    )
    fun observeActive(userId: String): Flow<WorkoutEntity?>

    @Query(
        "SELECT w.id AS id, w.name AS name, w.started_at AS started_at, w.updated_at AS updated_at, " +
            "(SELECT COUNT(*) FROM workout_exercise e WHERE e.workout_id = w.id AND e.deleted_at IS NULL) " +
            "AS exercise_count, " +
            "(SELECT COUNT(*) FROM workout_set s JOIN workout_exercise e ON s.workout_exercise_id = e.id " +
            "WHERE e.workout_id = w.id AND e.deleted_at IS NULL AND s.deleted_at IS NULL) AS set_count, " +
            "(SELECT COUNT(*) FROM recording r WHERE r.workout_id = w.id) AS recording_count " +
            "FROM workout w WHERE w.user_id = :userId AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL " +
            "ORDER BY w.started_at DESC",
    )
    fun observeHistory(userId: String): Flow<List<WorkoutSummary>>

    /** Workouts of every profile, the one in progress too. */
    @Query("SELECT COUNT(*) FROM workout WHERE deleted_at IS NULL")
    fun observeCount(): Flow<Int>

    @Insert
    suspend fun insertExercise(exercise: WorkoutExerciseEntity)

    @Query("SELECT * FROM workout_exercise WHERE workout_id = :workoutId AND deleted_at IS NULL ORDER BY position")
    fun observeExercises(workoutId: String): Flow<List<WorkoutExerciseEntity>>

    @Query("SELECT * FROM workout_exercise WHERE workout_id = :workoutId AND deleted_at IS NULL ORDER BY position")
    suspend fun exercises(workoutId: String): List<WorkoutExerciseEntity>

    @Insert
    suspend fun insertSet(set: WorkoutSetEntity)

    @Update
    suspend fun updateSet(set: WorkoutSetEntity)

    @Query("SELECT * FROM workout_set WHERE id = :id")
    suspend fun getSet(id: String): WorkoutSetEntity?

    @Query("UPDATE workout_set SET deleted_at = :now, updated_at = :now WHERE id = :id")
    suspend fun softDeleteSet(
        id: String,
        now: Long,
    )

    @Query("SELECT COALESCE(MAX(position), 0) FROM workout_set WHERE workout_exercise_id = :workoutExerciseId")
    suspend fun maxSetPosition(workoutExerciseId: String): Int

    @Query(
        "SELECT s.* FROM workout_set s JOIN workout_exercise e ON s.workout_exercise_id = e.id " +
            "WHERE e.workout_id = :workoutId AND e.deleted_at IS NULL AND s.deleted_at IS NULL " +
            "ORDER BY s.position",
    )
    fun observeSets(workoutId: String): Flow<List<WorkoutSetEntity>>

    @Query(
        "SELECT s.* FROM workout_set s JOIN workout_exercise e ON s.workout_exercise_id = e.id " +
            "WHERE e.workout_id = :workoutId AND e.deleted_at IS NULL AND s.deleted_at IS NULL " +
            "ORDER BY s.position",
    )
    suspend fun sets(workoutId: String): List<WorkoutSetEntity>
}
