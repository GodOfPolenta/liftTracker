// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlin.math.floor

/** How often the distance of the set being recorded is told, at most. */
const val DISTANCE_PERIOD_MS = 10_000L

/** The set being recorded and the whole metres covered. */
data class RecordedDistance(
    val ref: SetRef,
    val metres: Double,
)

/** The set of the running session and the whole metres covered; null without either. */
fun TreadmillRecording.recordedDistance(): RecordedDistance? {
    val ref = recordedSet() ?: return null
    val metres = state.value.live.distanceM ?: return null
    return RecordedDistance(ref, floor(metres))
}

/**
 * Tells [tell] the distance of the set being recorded every [DISTANCE_PERIOD_MS] while a session runs, and
 * null once when it ends. Without a session no timer runs.
 */
suspend fun feedDistance(
    state: Flow<TreadmillState>,
    recorded: () -> RecordedDistance?,
    tell: (RecordedDistance?) -> Unit,
) {
    state
        .map { it.startedAtMs }
        .distinctUntilChanged()
        .collectLatest { startedAtMs ->
            if (startedAtMs == null) {
                tell(null)
                return@collectLatest
            }
            while (true) {
                tell(recorded())
                delay(DISTANCE_PERIOD_MS)
            }
        }
}
