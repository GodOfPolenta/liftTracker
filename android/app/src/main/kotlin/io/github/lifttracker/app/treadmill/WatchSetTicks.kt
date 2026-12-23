// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.watch.WatchTicks
import java.time.Instant

/** Hands the ticks of the watch to the recording; the messages themselves stay as they are. */
class WatchSetTicks(
    private val recording: TreadmillRecording,
    private val now: () -> Instant = Instant::now,
) {
    private val ticks = WatchTicks()

    fun receive(message: String) {
        ticks.read(message, now().toEpochMilli()).forEach { tick ->
            val ref = setRef(tick.workout, tick.set) ?: return@forEach
            if (tick.done) recording.setDone(ref, tick.agoMs) else recording.setUndone(ref)
        }
    }
}
