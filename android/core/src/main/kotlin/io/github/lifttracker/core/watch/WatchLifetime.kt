// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

/** When the watch's workout service stops or only waits. All times are on one monotonic clock, in ms. */
object WatchLifetime {
    const val IDLE_LIMIT_MS = 10 * 60 * 1_000L
    const val ABANDONED_LIMIT_MS = 3 * 60 * 60 * 1_000L

    enum class Decision {
        KEEP,

        /** Only be there for the phone: nothing shown, measured or timed. */
        WAIT,
        STOP,
    }

    data class Activity(
        val hasWorkout: Boolean,
        val screenOpen: Boolean,
        val subscribed: Boolean,
        /** Last time there was a workout or an open screen. */
        val lastActive: Long,
        /** Last time a phone was subscribed or something was tapped. */
        val lastUsed: Long,
    )

    fun decide(
        now: Long,
        activity: Activity,
        openWithWorkout: Boolean,
    ): Decision {
        val over =
            with(activity) {
                if (hasWorkout) {
                    !subscribed && now - lastUsed >= ABANDONED_LIMIT_MS
                } else {
                    !screenOpen && now - lastActive >= IDLE_LIMIT_MS
                }
            }
        return when {
            !over -> Decision.KEEP
            openWithWorkout -> Decision.WAIT
            else -> Decision.STOP
        }
    }

    /**
     * Whether a service started in the background begins by waiting: not with a stored unfinished workout used
     * recently. [usedAtMs] and [nowMs] are wall clock times.
     */
    fun startsWaiting(
        openWithWorkout: Boolean,
        hasWorkout: Boolean,
        usedAtMs: Long,
        nowMs: Long,
    ): Boolean = openWithWorkout && !(hasWorkout && nowMs - usedAtMs < ABANDONED_LIMIT_MS)
}
