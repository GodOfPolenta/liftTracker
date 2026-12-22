// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.health

import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update

/** What the health screen shows about the syncs. */
data class HealthSyncStatus(
    val running: Boolean = false,
    /** Epoch ms of the last completed sync. */
    val lastSyncAt: Long? = null,
    val lastSent: Int = 0,
    val lastSkipped: Int = 0,
    val error: HealthError? = null,
)

interface HealthStateStore {
    val status: StateFlow<HealthSyncStatus>

    /** Epoch ms of the last attempt, 0 when there was none. */
    var lastAttemptAt: Long

    /** The changes token, only if it was saved for this [scope]. */
    fun token(scope: String): String?

    fun saveToken(
        token: String,
        scope: String,
    )

    fun setRunning(running: Boolean)

    fun recordSuccess(
        at: Long,
        sent: Int,
        skipped: Int,
    )

    fun recordError(error: HealthError)
}

/** Kept in private SharedPreferences, like the server settings. */
class PrefsHealthStateStore(
    private val prefs: SharedPreferences,
) : HealthStateStore {
    private val flow = MutableStateFlow(read())

    override val status: StateFlow<HealthSyncStatus> = flow

    override var lastAttemptAt: Long
        get() = prefs.getLong(KEY_ATTEMPT, 0)
        set(value) = prefs.edit().putLong(KEY_ATTEMPT, value).apply()

    override fun token(scope: String): String? =
        prefs.getString(KEY_TOKEN, null)?.takeIf { prefs.getString(KEY_SCOPE, null) == scope }

    override fun saveToken(
        token: String,
        scope: String,
    ) {
        prefs
            .edit()
            .putString(KEY_TOKEN, token)
            .putString(KEY_SCOPE, scope)
            .apply()
    }

    override fun setRunning(running: Boolean) = flow.update { it.copy(running = running) }

    override fun recordSuccess(
        at: Long,
        sent: Int,
        skipped: Int,
    ) {
        prefs
            .edit()
            .putLong(KEY_SYNC_AT, at)
            .putInt(KEY_SENT, sent)
            .putInt(KEY_SKIPPED, skipped)
            .remove(KEY_ERROR)
            .apply()
        flow.update { it.copy(lastSyncAt = at, lastSent = sent, lastSkipped = skipped, error = null) }
    }

    override fun recordError(error: HealthError) {
        prefs.edit().putString(KEY_ERROR, error.name).apply()
        flow.update { it.copy(error = error) }
    }

    private fun read() =
        HealthSyncStatus(
            lastSyncAt = prefs.getLong(KEY_SYNC_AT, 0).takeIf { it > 0 },
            lastSent = prefs.getInt(KEY_SENT, 0),
            lastSkipped = prefs.getInt(KEY_SKIPPED, 0),
            error = HealthError.entries.firstOrNull { it.name == prefs.getString(KEY_ERROR, null) },
        )

    private companion object {
        const val KEY_TOKEN = "changes_token"
        const val KEY_SCOPE = "changes_scope"
        const val KEY_ATTEMPT = "last_attempt_at"
        const val KEY_SYNC_AT = "last_sync_at"
        const val KEY_SENT = "last_sent"
        const val KEY_SKIPPED = "last_skipped"
        const val KEY_ERROR = "last_error"
    }
}
