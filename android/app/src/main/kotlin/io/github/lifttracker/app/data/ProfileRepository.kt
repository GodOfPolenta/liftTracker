// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.data

import android.content.SharedPreferences
import io.github.lifttracker.app.db.UserDao
import io.github.lifttracker.core.id.UuidV7
import io.github.lifttracker.core.model.User
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Profiles (users) on this device, and which one is active. */
class ProfileRepository(
    private val userDao: UserDao,
    private val prefs: SharedPreferences,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val ensuring = Mutex()

    private val activeId = MutableStateFlow(prefs.getString(KEY_ACTIVE, null))

    val profiles: Flow<List<User>> = userDao.observeAll().map { list -> list.map { it.toDomain() } }

    val activeProfileId: StateFlow<String?> = activeId.asStateFlow()

    suspend fun create(
        displayName: String,
        locale: String,
    ): User {
        val now = clock()
        val user = User(id = UuidV7.generate(now), displayName = displayName.trim(), locale = locale)
        userDao.insert(user.toEntity(createdAt = now, updatedAt = now))
        if (activeId.value == null) select(user.id)
        return user
    }

    /** Makes sure a profile is active, creating one called [displayName] when there is none at all. */
    suspend fun ensureActive(
        displayName: String,
        locale: String,
    ) = ensuring.withLock {
        val existing = profiles.first()
        if (existing.any { it.id == activeId.value }) return@withLock
        val first = existing.firstOrNull()
        if (first != null) select(first.id) else select(create(displayName, locale).id)
    }

    fun select(id: String) {
        prefs.edit().putString(KEY_ACTIVE, id).apply()
        activeId.value = id
    }

    suspend fun delete(id: String) {
        userDao.softDelete(id, clock())
        if (activeId.value == id) {
            prefs.edit().remove(KEY_ACTIVE).apply()
            activeId.value = null
        }
    }

    private companion object {
        const val KEY_ACTIVE = "active_profile_id"
    }
}
