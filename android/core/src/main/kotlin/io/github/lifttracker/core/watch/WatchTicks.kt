// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

/** A set ticked, or unticked, on the watch. */
data class WatchTick(
    val workout: String,
    val set: String,
    val done: Boolean,
    /** How long ago the watch says it was made, never below 0. */
    val agoMs: Long,
)

private const val MAX_AGE_MS = 30_000L
private const val MAX_SKEW_MS = 30_000L
private const val REMEMBERED = 500

/**
 * The `done` and `undo` of the messages of the watch that the app acts on by itself
 * (docs/treadmill.md, "One press to end"). The watch sends events again until the page has
 * them, so each one counts only once. Not thread safe.
 */
class WatchTicks {
    private val seen = LinkedHashSet<WatchEvent>()

    /** In the order of the message; empty for a message that is not events or is malformed. */
    fun read(
        message: String,
        nowMs: Long,
    ): List<WatchTick> {
        val events =
            try {
                EventQueue.parseEvents(message)
            } catch (_: IllegalArgumentException) {
                return emptyList()
            }
        return events.mapNotNull { event ->
            // Only these tick: the start of a timed set, `begin` and `end` do not.
            if (event.type != WatchEventType.DONE && event.type != WatchEventType.UNDO) return@mapNotNull null
            val set = event.set ?: return@mapNotNull null
            // What identifies it: the rest may be written differently when it is sent again.
            val key = event.copy(load = null, reps = null, pushes = emptyList(), durationS = null)
            if (!seen.add(key)) return@mapNotNull null
            if (seen.size > REMEMBERED) seen.remove(seen.first())
            val done = event.type == WatchEventType.DONE
            // An old or impossible tick leaves the belt alone; an untick is always heard.
            val timely = event.atMs >= nowMs - MAX_AGE_MS && event.atMs <= nowMs + MAX_SKEW_MS
            if (done && !timely) return@mapNotNull null
            WatchTick(event.workout, set, done, (nowMs - event.atMs).coerceAtLeast(0))
        }
    }
}
