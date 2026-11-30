// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.sensor.RoleCode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

data class WatchState(
    val running: Boolean = false,
    val advertising: Boolean = false,
    val connected: Boolean = false,
    val streaming: Boolean = false,
    val rateHz: Int = 0,
    val role: Int = RoleCode.LEFT_WRIST,
    val samplesSent: Long = 0,
    val dropped: Long = 0,
    val name: String = "",
    val error: String? = null,
)

/** State shared by [WatchSensorService] and the screen (same process). */
object WatchStatus {
    private val _state = MutableStateFlow(WatchState())
    val state: StateFlow<WatchState> = _state.asStateFlow()

    fun update(transform: (WatchState) -> WatchState) = _state.update(transform)
}
