// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.pairing

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import io.github.lifttracker.app.sync.asksBeforeMoving
import io.github.lifttracker.core.sync.ClaimResult
import io.github.lifttracker.core.sync.PairingLink
import io.github.lifttracker.core.sync.ServerUrl
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** The question shown for a pairing link, and how connecting went. */
data class PairingState(
    val link: PairingLink,
    /** The configured server this one takes the place of; null when there is none or it is the same. */
    val replaces: String? = null,
    /** The page inside the app is shown: its workouts do not go to the server by themselves. */
    val leavesPhonePage: Boolean = false,
    /** Changes that would stay behind under the old origin; 0 when there is nothing to warn about. */
    val unsent: Int = 0,
    val connecting: Boolean = false,
    val failure: ClaimResult? = null,
) {
    val cleartextWarning: Boolean get() = ServerUrl.needsCleartextWarning(link.server)
}

/** What connecting needs from the rest of the app. */
class PairingActions(
    val currentServer: () -> String?,
    val onPhonePage: () -> Boolean,
    val unsent: () -> Int,
    val claim: suspend (server: String, code: String) -> ClaimResult,
    val save: (server: String, token: String) -> Unit,
    /** The app needs a local profile; [name] is for the one made on a first start. */
    val ensureProfile: suspend (name: String) -> Unit,
)

/** A link only asks: nothing is sent to its server until [connect]. */
class PairingViewModel(
    private val actions: PairingActions,
) : ViewModel() {
    private val _state = MutableStateFlow<PairingState?>(null)
    val state: StateFlow<PairingState?> = _state

    private val _connected = MutableStateFlow(false)

    /** True after a successful connection, until [connectedShown]. */
    val connected: StateFlow<Boolean> = _connected

    fun open(text: String) {
        val link = PairingLink.parse(text) ?: return
        if (_state.value?.connecting == true) return
        val unsent = actions.unsent()
        _state.value =
            PairingState(
                link,
                replaces = actions.currentServer()?.takeIf { it != link.server },
                leavesPhonePage = actions.onPhonePage(),
                unsent = if (asksBeforeMoving(actions.currentServer(), link.server, unsent)) unsent else 0,
            )
    }

    fun connect() {
        val current = _state.value ?: return
        if (current.connecting) return
        _state.value = current.copy(connecting = true, failure = null)
        viewModelScope.launch {
            val result = actions.claim(current.link.server, current.link.code)
            if (result is ClaimResult.Connected) {
                actions.save(current.link.server, result.token)
                actions.ensureProfile(result.userName)
                _state.value = null
                _connected.value = true
            } else {
                _state.update { it?.copy(connecting = false, failure = result) }
            }
        }
    }

    fun cancel() {
        // The code may be spent already, so a running call is left to finish.
        if (_state.value?.connecting != true) _state.value = null
    }

    fun connectedShown() {
        _connected.value = false
    }
}
