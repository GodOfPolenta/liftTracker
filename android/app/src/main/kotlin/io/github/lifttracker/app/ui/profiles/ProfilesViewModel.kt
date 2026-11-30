// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.profiles

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import io.github.lifttracker.app.data.ProfileRepository
import io.github.lifttracker.core.model.User
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class ProfilesState(
    val loading: Boolean = true,
    val profiles: List<User> = emptyList(),
    val activeId: String? = null,
) {
    val active: User? get() = profiles.firstOrNull { it.id == activeId }
}

class ProfilesViewModel(
    private val repository: ProfileRepository,
) : ViewModel() {
    val state: StateFlow<ProfilesState> =
        combine(repository.profiles, repository.activeProfileId) { profiles, activeId ->
            ProfilesState(loading = false, profiles = profiles, activeId = activeId)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), ProfilesState())

    fun create(
        name: String,
        locale: String,
    ) {
        if (name.isBlank()) return
        viewModelScope.launch { repository.create(name, locale) }
    }

    fun select(id: String) = repository.select(id)

    fun delete(id: String) {
        viewModelScope.launch { repository.delete(id) }
    }

    private companion object {
        const val STOP_TIMEOUT_MS = 5_000L
    }
}
