// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

data class HeartRateState(
    val running: Boolean = false,
    val advertising: Boolean = false,
    val connectedCount: Int = 0,
    val bpm: Int? = null,
    val error: String? = null,
)

/** State shared by [HeartRateService] and [HeartRateActivity] (same process). */
object HeartRateStatus {
    private val _state = MutableStateFlow(HeartRateState())
    val state: StateFlow<HeartRateState> = _state.asStateFlow()

    fun update(transform: (HeartRateState) -> HeartRateState) = _state.update(transform)
}
