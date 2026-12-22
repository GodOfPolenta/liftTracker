// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.health

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.health.HealthAvailability
import io.github.lifttracker.app.health.SessionMetric
import io.github.lifttracker.core.health.HealthType
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

data class HealthAccess(
    val availability: HealthAvailability,
    val granted: Set<HealthType> = emptySet(),
    val serverConfigured: Boolean = false,
    val metrics: Set<SessionMetric> = emptySet(),
)

class HealthDataViewModel(
    application: Application,
) : AndroidViewModel(application) {
    private val container = (application as LiftTrackerApplication).container

    val status = container.healthSync.status

    private val _access = MutableStateFlow<HealthAccess?>(null)

    /** Null until the first check. */
    val access: StateFlow<HealthAccess?> = _access

    /** Permissions can change outside the app, so this runs each time the screen comes back. */
    fun refresh() {
        viewModelScope.launch {
            val sync = container.healthSync
            _access.value =
                HealthAccess(
                    availability = sync.availability(),
                    granted = sync.grantedTypes(),
                    serverConfigured = container.sync.config != null,
                    metrics = sync.grantedMetrics(),
                )
        }
    }

    fun onPermissionsResult() {
        refresh()
        syncNow()
    }

    fun syncNow() = container.syncHealth(onlyIfDue = false)
}
