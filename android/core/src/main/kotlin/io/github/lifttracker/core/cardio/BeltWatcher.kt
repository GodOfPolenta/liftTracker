// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.cardio

sealed interface BeltEvent {
    /** A session should start; the belt has been moving since [sinceMs]. */
    data class Start(
        val sinceMs: Long,
    ) : BeltEvent

    /** The session should end at [lastMovedMs]. */
    data class End(
        val lastMovedMs: Long,
    ) : BeltEvent
}

/**
 * When a session starts and ends by itself (docs/treadmill.md, "Automatic recording").
 * Fed about once per second with a monotonic time; not thread safe.
 */
class BeltWatcher {
    private var armed = true
    private var movingSinceMs: Long? = null
    private var stillSinceMs: Long? = null
    private var lastMovedMs: Long? = null

    /** A new connection counts as a belt that has been still. */
    fun newConnection() {
        armed = true
        movingSinceMs = null
        stillSinceMs = null
    }

    /** [movingAtMs] is null when the session is started by hand. */
    fun sessionStarted(movingAtMs: Long?) {
        armed = false
        lastMovedMs = movingAtMs
        stillSinceMs = null
    }

    /** A session was stopped, saved or discarded: the belt has to be still before the next one. */
    fun sessionClosed() {
        armed = false
        movingSinceMs = null
    }

    /**
     * [speedMps] is null when it is not known. [blocked] while a session waits to be saved.
     */
    fun update(
        atMs: Long,
        speedMps: Double?,
        recording: Boolean,
        blocked: Boolean,
    ): BeltEvent? {
        if (speedMps == null) {
            movingSinceMs = null
            stillSinceMs = null
            return null
        }
        return if (speedMps >= MOVING_MPS) {
            moving(atMs, recording, blocked)
        } else {
            still(atMs, recording)
        }
    }

    private fun moving(
        atMs: Long,
        recording: Boolean,
        blocked: Boolean,
    ): BeltEvent? {
        stillSinceMs = null
        lastMovedMs = atMs
        val since = movingSinceMs ?: atMs.also { movingSinceMs = it }
        val start = !recording && !blocked && armed && atMs - since >= START_AFTER_MS
        return if (start) BeltEvent.Start(since) else null
    }

    private fun still(
        atMs: Long,
        recording: Boolean,
    ): BeltEvent? {
        movingSinceMs = null
        if (!recording) {
            armed = true
            return null
        }
        val since = stillSinceMs ?: atMs.also { stillSinceMs = it }
        // A session started by hand on a belt that never moved is not ended by itself.
        val moved = lastMovedMs ?: return null
        return if (atMs - since >= END_AFTER_MS) BeltEvent.End(moved) else null
    }

    companion object {
        const val MOVING_MPS = 0.1
        const val START_AFTER_MS = 3_000L
        const val END_AFTER_MS = 180_000L
    }
}
