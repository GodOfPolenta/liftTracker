// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface UserDao {
    @Query("SELECT * FROM user WHERE deleted_at IS NULL ORDER BY display_name COLLATE NOCASE")
    fun observeAll(): Flow<List<UserEntity>>

    @Query("SELECT * FROM user WHERE id = :id AND deleted_at IS NULL")
    suspend fun get(id: String): UserEntity?

    @Insert
    suspend fun insert(user: UserEntity)

    @Update
    suspend fun update(user: UserEntity)

    @Query("UPDATE user SET deleted_at = :now, updated_at = :now WHERE id = :id")
    suspend fun softDelete(
        id: String,
        now: Long,
    )
}
