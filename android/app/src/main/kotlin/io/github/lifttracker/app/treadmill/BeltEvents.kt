// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.BeltWatcher

/**
 * The belt's events for home automations (docs/automations.md). Somebody may cut the treadmill's
 * power on "stopped": [seen] only takes a speed the machine has just reported.
 */
class BeltEvents(
    private val send: (String) -> Unit,
) {
    /** The belt moved and its stop has not been told yet. */
    private var moved = false

    /** While [recording], a still belt is only a short stop. */
    fun seen(
        speedMps: Double,
        recording: Boolean,
    ) {
        val moving = speedMps >= BeltWatcher.MOVING_MPS
        if (moving && !moved) {
            moved = true
            send(STARTED)
        } else if (!moving && moved && !recording) {
            moved = false
            send(STOPPED)
        }
    }

    /** The link is gone: what the belt does now is unknown, so nothing is sent. */
    fun reset() {
        moved = false
    }

    companion object {
        const val OPENED = "treadmill.opened"
        const val STARTED = "treadmill.started"
        const val STOPPED = "treadmill.stopped"
    }
}
