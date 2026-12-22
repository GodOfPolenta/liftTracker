// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.app.sync.ServerApi
import io.github.lifttracker.app.sync.ServerConfig
import io.github.lifttracker.core.sync.UploadError
import io.github.lifttracker.core.sync.UploadRules
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

data class CardioList(
    val sessions: List<LocalCardio> = emptyList(),
    /** Why the last upload failed, null when it did not. */
    val error: UploadError? = null,
)

/** The saved sessions and their upload to the backend; without a server they just stay local. */
class CardioSync(
    private val store: CardioStore,
    private val server: () -> ServerConfig?,
    private val api: ServerApi,
) {
    private val lock = Mutex()
    private val flow = MutableStateFlow(CardioList(store.sessions()))

    val list: StateFlow<CardioList> = flow.asStateFlow()

    fun refresh() = flow.update { it.copy(sessions = store.sessions()) }

    /** Removes the local copy only. */
    fun delete(id: String) {
        store.delete(id)
        refresh()
    }

    /** Sends every saved session the server does not have yet. */
    suspend fun syncPending() {
        lock.withLock {
            val config = server() ?: return
            var failure: UploadError? = null
            for (session in store.sessions().filterNot { it.uploaded }.asReversed()) {
                val error = upload(config, session.header.id)
                if (error != null) failure = error
                // The others would fail the same way; a rejected one does not stop them.
                if (error != null && error != UploadError.REJECTED) break
            }
            flow.update { it.copy(error = failure) }
        }
    }

    private suspend fun upload(
        config: ServerConfig,
        id: String,
    ): UploadError? {
        // Deleted while the others were being sent.
        val json = store.json(id) ?: return null
        val code = api.putCardio(config, id, json).code ?: return UploadError.UNREACHABLE
        // A 409 means the server keeps a newer copy, which is as good as uploaded.
        val error = UploadRules.workoutError(code)
        if (error == null) {
            store.markUploaded(id)
            refresh()
        }
        return error
    }
}
