// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.produceState
import kotlinx.coroutines.delay

private const val SECONDS_PER_MINUTE = 60L
private const val SECONDS_PER_HOUR = 3600L
private const val MS_PER_S = 1000L

/** "05:07" below one hour, "1:05:07" from one hour on; negative values count as zero. */
fun formatElapsed(totalSeconds: Long): String {
    val s = totalSeconds.coerceAtLeast(0L)
    val hours = s / SECONDS_PER_HOUR
    val minutes = s % SECONDS_PER_HOUR / SECONDS_PER_MINUTE
    val seconds = s % SECONDS_PER_MINUTE
    return if (hours > 0) {
        "%d:%02d:%02d".format(hours, minutes, seconds)
    } else {
        "%02d:%02d".format(minutes, seconds)
    }
}

/** Whole seconds between two epoch-millisecond instants, never negative. */
fun elapsedSeconds(
    fromMs: Long,
    nowMs: Long,
): Long = ((nowMs - fromMs) / MS_PER_S).coerceAtLeast(0L)

/** Current time in epoch milliseconds, refreshed every [intervalMs] while the composable is shown. */
@Composable
fun rememberTicker(intervalMs: Long = MS_PER_S): State<Long> =
    produceState(initialValue = System.currentTimeMillis(), intervalMs) {
        while (true) {
            value = System.currentTimeMillis()
            delay(intervalMs)
        }
    }
