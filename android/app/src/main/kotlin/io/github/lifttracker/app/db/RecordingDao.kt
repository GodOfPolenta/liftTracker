// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query

@Dao
interface RecordingDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(recording: RecordingEntity)

    @Query("SELECT * FROM recording WHERE workout_id = :workoutId ORDER BY started_at")
    suspend fun forWorkout(workoutId: String): List<RecordingEntity>

    @Query("SELECT * FROM recording WHERE id = :id")
    suspend fun byId(id: String): RecordingEntity?

    @Query("DELETE FROM recording WHERE uri = :uri")
    suspend fun deleteByUri(uri: String)

    @Query("SELECT id FROM device WHERE hardware_id = :hardwareId LIMIT 1")
    suspend fun deviceIdByHardwareId(hardwareId: String): String?
}
