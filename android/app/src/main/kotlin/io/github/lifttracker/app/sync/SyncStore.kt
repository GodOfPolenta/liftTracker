// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.sync

import android.content.SharedPreferences
import io.github.lifttracker.app.web.WebOrigin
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

/** Where the page inside the app is shown from (ADR 0029). It never changes: the page's data are filed under it. */
const val PHONE_PAGE_URL = "https://lifttracker.localhost"

/**
 * Whether moving the app from [savedUrl] to [newUrl] must be asked first: the page keeps its data by
 * origin, so the [unsent] changes of the old one would stay behind.
 */
fun asksBeforeMoving(
    savedUrl: String?,
    newUrl: String,
    unsent: Int,
): Boolean = unsent > 0 && savedUrl != null && !WebOrigin.same(savedUrl, newUrl)

/** What is known about the uploads: the server settings and, per workout, the last result. */
data class SyncSnapshot(
    val config: ServerConfig?,
    /** Workout id to the `updated_at` (epoch ms) of the copy the server has. */
    val uploaded: Map<String, Long>,
    val errors: Map<String, UploadError>,
    /** Recording id to the SHA-256 of the file the server has. */
    val recordingsUploaded: Map<String, String> = emptyMap(),
    val recordingErrors: Map<String, UploadError> = emptyMap(),
    /** "Only this phone" was chosen; it stays while a server is connected, to come back to it. */
    val phoneOnly: Boolean = false,
    /** Changes the server's page has not sent yet, as it last said (`unsent` of docs/app-host.md). */
    val unsent: Int = 0,
) {
    /** The page the web view shows: the server's, else the phone's if chosen, else none. */
    val pageUrl: String? get() = config?.url ?: PHONE_PAGE_URL.takeIf { phoneOnly }

    val showsPhonePage: Boolean get() = config == null && phoneOnly
}

/**
 * Private SharedPreferences with the server settings and the per-workout upload state. Kept out of Room on
 * purpose (no schema change); the file is excluded from backups by the data extraction rules.
 */
@Suppress("TooManyFunctions")
class SyncStore(
    private val prefs: SharedPreferences,
    /** False for an app built without the page: the phone page cannot be chosen. */
    val hasPage: Boolean = true,
) {
    private val flow = MutableStateFlow(read())

    val snapshot: StateFlow<SyncSnapshot> = flow

    val config: ServerConfig? get() = flow.value.config

    fun saveConfig(
        url: String,
        token: String,
    ) {
        // The count belongs to the address: only the same origin keeps it.
        val unsent = if (WebOrigin.same(config?.url, url)) flow.value.unsent else 0
        val editor = prefs.edit()
        // What was asked and moved belongs to one connection.
        if (config != ServerConfig(url, token)) editor.forgetMove()
        editor
            .putString(KEY_URL, url)
            .putString(KEY_TOKEN, token)
            .putInt(KEY_UNSENT, unsent)
            .apply()
        flow.update { it.copy(config = configOf(url, token), unsent = unsent) }
    }

    fun clearConfig() {
        prefs
            .edit()
            .remove(KEY_URL)
            .remove(KEY_TOKEN)
            .remove(KEY_UNSENT)
            .forgetMove()
            .apply()
        flow.update { it.copy(config = null, unsent = 0) }
    }

    /**
     * Leaving a server (docs/app-host.md): it is forgotten and the phone's page chosen in one step, so there is
     * always a page to show. What was written for the phone's page is now to be read.
     */
    fun leaveForPhone() {
        if (!hasPage) return
        prefs
            .edit()
            .remove(KEY_URL)
            .remove(KEY_TOKEN)
            .remove(KEY_UNSENT)
            .forgetMove()
            .putBoolean(KEY_PHONE_ONLY, true)
            .putBoolean(KEY_HAND, true)
            .apply()
        flow.update { it.copy(config = null, unsent = 0, phoneOnly = true) }
    }

    /** `leaveServer` went to the end and the phone's page has not yet said it stored what it was left. */
    val handReady: Boolean get() = prefs.getBoolean(KEY_HAND, false)

    fun dropHand() {
        prefs.edit().remove(KEY_HAND).apply()
    }

    /** The question whether to upload the phone's data was answered on this connection. */
    val phoneAsked: Boolean get() = prefs.getBoolean(KEY_ASKED, false)

    /** The data of the phone are all on this server. */
    val phoneMoved: Boolean get() = prefs.getBoolean(KEY_MOVED, false)

    fun answerPhone(yes: Boolean) {
        if (config == null) return
        val editor = prefs.edit().putBoolean(KEY_ASKED, true)
        // A later "not now" does not stop an upload already agreed to.
        if (yes) editor.putBoolean(KEY_ACCEPTED, true)
        editor.apply()
    }

    /** `copyTaken`: believed only after a yes on this connection. */
    fun markPhoneMoved() {
        if (config == null || !prefs.getBoolean(KEY_ACCEPTED, false)) return
        prefs.edit().putBoolean(KEY_MOVED, true).apply()
    }

    fun markPhoneChanged() {
        prefs.edit().remove(KEY_MOVED).apply()
    }

    private fun SharedPreferences.Editor.forgetMove() = remove(KEY_ASKED).remove(KEY_ACCEPTED).remove(KEY_MOVED)

    /** What the server's page says is still to be sent; ignored without a server, as on the phone page. */
    fun keepUnsent(count: Int) {
        if (config == null) return
        val unsent = count.coerceAtLeast(0)
        prefs.edit().putInt(KEY_UNSENT, unsent).apply()
        flow.update { it.copy(unsent = unsent) }
    }

    fun choosePhoneOnly() {
        if (!hasPage) return
        prefs.edit().putBoolean(KEY_PHONE_ONLY, true).apply()
        flow.update { it.copy(phoneOnly = true) }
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

    fun markRecordingUploaded(
        recordingId: String,
        sha256: String,
    ) {
        prefs
            .edit()
            .putString(REC_UPLOADED + recordingId, sha256)
            .remove(REC_ERROR + recordingId)
            .apply()
        flow.update {
            it.copy(
                recordingsUploaded = it.recordingsUploaded + (recordingId to sha256),
                recordingErrors = it.recordingErrors - recordingId,
            )
        }
    }

    fun markRecordingError(
        recordingId: String,
        error: UploadError,
    ) {
        prefs.edit().putString(REC_ERROR + recordingId, error.name).apply()
        flow.update { it.copy(recordingErrors = it.recordingErrors + (recordingId to error)) }
    }

    private fun read(): SyncSnapshot {
        val all = prefs.all
        return SyncSnapshot(
            phoneOnly = hasPage && prefs.getBoolean(KEY_PHONE_ONLY, false),
            config = configOf(prefs.getString(KEY_URL, null), prefs.getString(KEY_TOKEN, null)),
            unsent = prefs.getInt(KEY_UNSENT, 0),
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
            recordingsUploaded =
                all.entries
                    .filter { it.key.startsWith(REC_UPLOADED) && it.value is String }
                    .associate { it.key.removePrefix(REC_UPLOADED) to it.value as String },
            recordingErrors =
                all.entries
                    .filter { it.key.startsWith(REC_ERROR) }
                    .mapNotNull { e ->
                        UploadError.entries
                            .firstOrNull { it.name == e.value }
                            ?.let { e.key.removePrefix(REC_ERROR) to it }
                    }.toMap(),
        )
    }

    private fun configOf(
        url: String?,
        token: String?,
    ): ServerConfig? = if (url.isNullOrBlank() || token.isNullOrBlank()) null else ServerConfig(url, token)

    private companion object {
        const val KEY_PHONE_ONLY = "phone_only"
        const val KEY_ASKED = "phone_asked"
        const val KEY_ACCEPTED = "phone_accepted"
        const val KEY_MOVED = "phone_moved"
        const val KEY_HAND = "hand_ready"
        const val KEY_URL = "server_url"
        const val KEY_TOKEN = "server_token"
        const val KEY_UNSENT = "unsent"
        const val UPLOADED = "uploaded."
        const val ERROR = "error."
        const val REC_UPLOADED = "rec_uploaded."
        const val REC_ERROR = "rec_error."
    }
}
