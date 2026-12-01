// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.sync

import android.content.SharedPreferences
import io.github.lifttracker.core.sync.UploadError
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update

/** Server address and token of this installation. The token is never logged or exported. */
data class ServerConfig(
    val url: String,
    val token: String,
) {
    // The default data-class text would print the token.
    override fun toString(): String = "ServerConfig(url=$url, token=***)"
}

/** What is known about the uploads: the server settings and, per workout, the last result. */
data class SyncSnapshot(
    val config: ServerConfig?,
    /** Workout id to the `updated_at` (epoch ms) of the copy the server has. */
    val uploaded: Map<String, Long>,
    val errors: Map<String, UploadError>,
)

/**
 * Private SharedPreferences with the server settings and the per-workout upload state. Kept out of Room on
 * purpose (no schema change); the file is excluded from backups by the data extraction rules.
 */
class SyncStore(
    private val prefs: SharedPreferences,
) {
    private val flow = MutableStateFlow(read())

    val snapshot: StateFlow<SyncSnapshot> = flow

    val config: ServerConfig? get() = flow.value.config

    fun saveConfig(
        url: String,
        token: String,
    ) {
        prefs
            .edit()
            .putString(KEY_URL, url)
            .putString(KEY_TOKEN, token)
            .apply()
        flow.update { it.copy(config = configOf(url, token)) }
    }

    fun clearConfig() {
        prefs
            .edit()
            .remove(KEY_URL)
            .remove(KEY_TOKEN)
            .apply()
        flow.update { it.copy(config = null) }
    }

    fun markUploaded(
        workoutId: String,
        updatedAt: Long,
    ) {
        prefs
            .edit()
            .putLong(UPLOADED + workoutId, updatedAt)
            .remove(ERROR + workoutId)
            .apply()
        flow.update { it.copy(uploaded = it.uploaded + (workoutId to updatedAt), errors = it.errors - workoutId) }
    }

    fun markError(
        workoutId: String,
        error: UploadError,
    ) {
        prefs.edit().putString(ERROR + workoutId, error.name).apply()
        flow.update { it.copy(errors = it.errors + (workoutId to error)) }
    }

    private fun read(): SyncSnapshot {
        val all = prefs.all
        return SyncSnapshot(
            config = configOf(prefs.getString(KEY_URL, null), prefs.getString(KEY_TOKEN, null)),
            uploaded =
                all.entries
                    .filter { it.key.startsWith(UPLOADED) && it.value is Long }
                    .associate { it.key.removePrefix(UPLOADED) to it.value as Long },
            errors =
                all.entries
                    .filter { it.key.startsWith(ERROR) }
                    .mapNotNull { e ->
                        UploadError.entries.firstOrNull { it.name == e.value }?.let { e.key.removePrefix(ERROR) to it }
                    }.toMap(),
        )
    }

    private fun configOf(
        url: String?,
        token: String?,
    ): ServerConfig? = if (url.isNullOrBlank() || token.isNullOrBlank()) null else ServerConfig(url, token)

    private companion object {
        const val KEY_URL = "server_url"
        const val KEY_TOKEN = "server_token"
        const val UPLOADED = "uploaded."
        const val ERROR = "error."
    }
}
