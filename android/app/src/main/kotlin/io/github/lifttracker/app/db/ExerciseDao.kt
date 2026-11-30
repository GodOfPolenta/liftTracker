// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface ExerciseDao {
    /** Catalog exercises (no owner) and the user's own, not archived. */
    @Query(
        "SELECT * FROM exercise WHERE (user_id = :userId OR user_id IS NULL) AND archived = 0 " +
            "AND deleted_at IS NULL ORDER BY name_en COLLATE NOCASE",
    )
    fun observeForUser(userId: String): Flow<List<ExerciseEntity>>

    @Query("SELECT * FROM exercise WHERE id IN (:ids)")
    suspend fun getMany(ids: List<String>): List<ExerciseEntity>

    @Query("SELECT * FROM exercise WHERE id IN (:ids)")
    fun observeMany(ids: List<String>): Flow<List<ExerciseEntity>>

    @Query("SELECT * FROM exercise WHERE id = :id")
    suspend fun get(id: String): ExerciseEntity?

    @Insert
    suspend fun insert(exercise: ExerciseEntity)
}
