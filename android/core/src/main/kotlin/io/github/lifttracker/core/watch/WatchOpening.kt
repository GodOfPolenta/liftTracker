// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

/** When the watch opens the workout screen by itself (`docs/watch-protocol.md`). */
object WatchOpening {
    /** Once per workout: [lastShown] is the id of the one shown last. */
    fun shouldOpen(
        enabled: Boolean,
        workout: String?,
        lastShown: String?,
        screenOpen: Boolean,
    ): Boolean = enabled && workout != null && workout != lastShown && !screenOpen
}
