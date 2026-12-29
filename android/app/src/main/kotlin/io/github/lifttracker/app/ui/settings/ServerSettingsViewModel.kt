// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.settings

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.R
import io.github.lifttracker.app.data.deviceLocale
import io.github.lifttracker.app.sync.DownloadResult
import io.github.lifttracker.app.sync.ServerApi
import io.github.lifttracker.app.sync.ServerConfig
import io.github.lifttracker.app.sync.SyncSnapshot
import io.github.lifttracker.app.sync.asksBeforeMoving
import io.github.lifttracker.core.sync.ClaimResult
import io.github.lifttracker.core.sync.ConnectionStatus
import io.github.lifttracker.core.sync.Credential
import io.github.lifttracker.core.sync.ServerUrl
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ServerSettingsState(
    val url: String = "",
    val token: String = "",
    val showToken: Boolean = false,
    val urlInvalid: Boolean = false,
    /** Save was tapped without a code or a token. */
    val tokenMissing: Boolean = false,
    /** The code is being claimed. */
    val claiming: Boolean = false,
    val claimFailure: ClaimResult? = null,
    /** Save would move to another origin with changes still to send: that many, asked first. */
    val askMove: Int? = null,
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

    /** Which page is shown, for what connecting and removing do to the workouts on the phone. */
    val sync: StateFlow<SyncSnapshot> = store.snapshot

    init {
        viewModelScope.launch {
            combine(container.profiles.profiles, container.profiles.activeProfileId) { list, id ->
                list.firstOrNull { it.id == id }?.displayName
            }.collect { name -> _state.update { it.copy(profileName = name) } }
        }
        // A pairing link can change the server while this model lives.
        viewModelScope.launch {
            store.snapshot
                .map { it.config }
                .distinctUntilChanged()
                .drop(1)
                .collect { config ->
                    // Removed, or left from the page: nothing of it stays filled in.
                    if (config == null) {
                        _state.update { ServerSettingsState(profileName = it.profileName) }
                        return@collect
                    }
                    _state.update {
                        it.copy(
                            url = config.url,
                            token = config.token,
                            saved = true,
                            tokenMissing = false,
                            claimFailure = null,
                            cleartextWarning = ServerUrl.needsCleartextWarning(config.url),
                        )
                    }
                }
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
                claimFailure = null,
                saved = false,
            )
        }

    fun onTokenChange(value: String) =
        _state.update {
            it.copy(token = value.trim(), tokenMissing = false, claimFailure = null, status = null, saved = false)
        }

    fun toggleToken() = _state.update { it.copy(showToken = !it.showToken) }

    /** The answer to [ServerSettingsState.askMove]. */
    fun answerMove(change: Boolean) {
        _state.update { it.copy(askMove = null) }
        if (change) save(moveAccepted = true)
    }

    fun save(moveAccepted: Boolean = false) {
        val s = _state.value
        val url = ServerUrl.normalize(s.url)
        if (url == null) {
            _state.update { it.copy(urlInvalid = true) }
            return
        }
        if (s.claiming) return
        // A token saved before stays good whatever it looks like.
        val kept = s.token.isNotEmpty() && s.token == store.config?.token
        // Removing the server is its own button, which asks first.
        val credential = if (kept) Credential.Token(s.token) else Credential.read(s.token)
        // Asked before anything happens: a code must not be spent for a change not made.
        val unsent = store.snapshot.value.unsent
        if (credential != null && !moveAccepted && asksBeforeMoving(store.config?.url, url, unsent)) {
            _state.update { it.copy(askMove = unsent) }
            return
        }
        when (credential) {
            null -> _state.update { it.copy(tokenMissing = true) }
            is Credential.Token -> {
                store.saveConfig(url, credential.token)
                ensureProfile(getApplication<Application>().getString(R.string.profiles_default_name))
                _state.update { it.copy(url = url, saved = true) }
            }
            is Credential.Code -> claim(url, credential.code)
        }
    }

    private fun claim(
        url: String,
        code: String,
    ) {
        _state.update { it.copy(url = url, claiming = true, claimFailure = null, status = null) }
        viewModelScope.launch {
            val result = container.claimPairing(url, code)
            if (result is ClaimResult.Connected) {
                store.saveConfig(url, result.token)
                ensureProfile(result.userName)
                _state.update { it.copy(url = url, token = result.token, claiming = false, saved = true) }
            } else {
                _state.update { it.copy(claiming = false, claimFailure = result) }
            }
        }
    }

    /** On a first start there is no profile yet: connecting makes it, as a pairing link does. */
    private fun ensureProfile(name: String) {
        viewModelScope.launch { container.profiles.ensureActive(name, deviceLocale()) }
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
