// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.settings

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.sync.DownloadResult
import io.github.lifttracker.app.sync.ServerApi
import io.github.lifttracker.app.sync.ServerConfig
import io.github.lifttracker.core.sync.ConnectionStatus
import io.github.lifttracker.core.sync.ServerUrl
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ServerSettingsState(
    val url: String = "",
    val token: String = "",
    val showToken: Boolean = false,
    val urlInvalid: Boolean = false,
    /** Save was tapped without a token. */
    val tokenMissing: Boolean = false,
    val cleartextWarning: Boolean = false,
    val testing: Boolean = false,
    val status: ConnectionStatus? = null,
    /** HTTP status of an [ConnectionStatus.OTHER] result. */
    val httpCode: Int? = null,
    val saved: Boolean = false,
    /** Display name of the active profile, where downloaded workouts are stored; null when there is none. */
    val profileName: String? = null,
    val downloading: Boolean = false,
    val downloadDone: Int = 0,
    val downloadTotal: Int = 0,
    val downloadResult: DownloadResult? = null,
)

class ServerSettingsViewModel(
    application: Application,
) : AndroidViewModel(application) {
    private val store = (application as LiftTrackerApplication).container.sync
    private val container = (application as LiftTrackerApplication).container
    private val api = ServerApi()

    private val _state =
        MutableStateFlow(
            store.config
                .let { ServerSettingsState(it?.url.orEmpty(), it?.token.orEmpty(), saved = it != null) }
                .let { it.copy(cleartextWarning = ServerUrl.needsCleartextWarning(it.url)) },
        )
    val state: StateFlow<ServerSettingsState> = _state

    init {
        viewModelScope.launch {
            combine(container.profiles.profiles, container.profiles.activeProfileId) { list, id ->
                list.firstOrNull { it.id == id }?.displayName
            }.collect { name -> _state.update { it.copy(profileName = name) } }
        }
    }

    /** Downloads the server history into the active profile. */
    fun downloadHistory() {
        val userId = container.profiles.activeProfileId.value ?: return
        if (_state.value.downloading) return
        _state.update { it.copy(downloading = true, downloadDone = 0, downloadTotal = 0, downloadResult = null) }
        viewModelScope.launch {
            val result =
                container.downloader.download(userId) { done, total ->
                    _state.update { it.copy(downloadDone = done, downloadTotal = total) }
                }
            _state.update { it.copy(downloading = false, downloadResult = result) }
        }
    }

    fun onUrlChange(value: String) =
        _state.update {
            it.copy(
                url = value,
                urlInvalid = false,
                cleartextWarning = ServerUrl.needsCleartextWarning(value),
                status = null,
                saved = false,
            )
        }

    fun onTokenChange(value: String) =
        _state.update { it.copy(token = value.trim(), tokenMissing = false, status = null, saved = false) }

    fun toggleToken() = _state.update { it.copy(showToken = !it.showToken) }

    fun save() {
        val s = _state.value
        val url = ServerUrl.normalize(s.url)
        if (url == null) {
            _state.update { it.copy(urlInvalid = true) }
            return
        }
        // Removing the server is its own button, which asks first.
        if (s.token.isEmpty()) {
            _state.update { it.copy(tokenMissing = true) }
            return
        }
        store.saveConfig(url, s.token)
        _state.update { it.copy(url = url, saved = true) }
    }

    fun clear() {
        store.clearConfig()
        _state.update { ServerSettingsState(profileName = it.profileName) }
    }

    fun test() {
        val s = _state.value
        val url = ServerUrl.normalize(s.url)
        if (url == null) {
            _state.update { it.copy(urlInvalid = true) }
            return
        }
        _state.update { it.copy(testing = true, status = null, url = url) }
        viewModelScope.launch {
            val (status, code) = api.testConnection(ServerConfig(url, s.token))
            _state.update { it.copy(testing = false, status = status, httpCode = code) }
        }
    }
}
