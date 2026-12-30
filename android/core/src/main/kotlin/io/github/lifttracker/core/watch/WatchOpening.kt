// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

/** When the watch opens the workout screen by itself (`docs/watch-protocol.md`). */
object WatchOpening {
    /** What the phone asks the watch to open; the filter in the manifest of `:wear` says the same. */
    const val ADDRESS = "lifttracker://watch/workout"

    /** How the phone finds the watches with our app; also in `res/values/wear.xml` of `:wear`. */
    const val CAPABILITY = "lifttracker_workout"

    /** Whether the phone asks the watch to open: once per workout, and [lastAsked] is the last it asked for. */
    fun shouldAsk(
        workout: String?,
        lastAsked: String?,
    ): Boolean = workout != null && workout != lastAsked

    /**
     * Once per workout: [lastShown] is the id of the one shown last. Never for a workout started on this
     * watch ([begunOn] is [watch]).
     */
    fun shouldOpen(
        enabled: Boolean,
        workout: String?,
        lastShown: String?,
        screenOpen: Boolean,
        begunOn: String? = null,
        watch: String? = null,
    ): Boolean =
        enabled && workout != null && workout != lastShown && !screenOpen && (begunOn == null || begunOn != watch)
}
