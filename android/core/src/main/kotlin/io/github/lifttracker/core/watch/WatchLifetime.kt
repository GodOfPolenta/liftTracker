// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

/** When the watch's workout service stops by itself. All times are on one monotonic clock, in ms. */
object WatchLifetime {
    const val IDLE_LIMIT_MS = 10 * 60 * 1_000L
    const val ABANDONED_LIMIT_MS = 3 * 60 * 60 * 1_000L

    fun shouldStop(
        now: Long,
        hasWorkout: Boolean,
        screenOpen: Boolean,
        subscribed: Boolean,
        /** Last time there was a workout or an open screen. */
        lastActive: Long,
        /** Last time a phone was subscribed or something was tapped. */
        lastUsed: Long,
    ): Boolean =
        if (hasWorkout) {
            !subscribed && now - lastUsed >= ABANDONED_LIMIT_MS
        } else {
            !screenOpen && now - lastActive >= IDLE_LIMIT_MS
        }
}
