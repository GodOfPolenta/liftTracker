// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.util.Log
import io.github.lifttracker.core.reps.RepCount
import io.github.lifttracker.core.reps.SetToCount
import java.util.Locale

/** What the rep counting does, to find out why a set was not counted: `adb logcat -s lifttracker-reps`. */
class MotionLog(
    private val periodMs: Long,
) {
    private var set: String? = null
    private var samples = 0
    private var count: RepCount? = null

    fun setToDo(next: SetToCount?) {
        if (next?.id == set) return
        set = next?.id
        write(if (next == null) "no set to count" else "set ${next.id.takeLast(ID_LENGTH)}, reps ${next.reps}")
    }

    fun sensors(state: String) = write("sensors $state")

    fun learned() = write("movement learned")

    fun sample() {
        samples++
    }

    /** Once per period; writes only a new count, or a period with samples missing. */
    fun counted(next: RepCount?) {
        if (samples < MIN_SAMPLES) write("only $samples samples in $periodMs ms")
        samples = 0
        // The shape is a new object at every count.
        val found = next?.copy(shape = null)
        if (found == count) return
        count = found
        if (next != null) {
            val seconds = next.endS - next.startS
            val how = if (next.known) "known movement" else "alike cycles"
            write("%d reps in %.1f s, score %.2f, %s".format(Locale.ROOT, next.reps, seconds, next.score, how))
        }
    }

    private fun write(line: String) {
        Log.i(TAG, line)
    }

    private companion object {
        const val TAG = "lifttracker-reps"

        /** The end of the id: the start of a UUIDv7 is its time, the same for sets made together. */
        const val ID_LENGTH = 6

        /** Of the 100 expected in 2 s; the counter needs 25 a second. */
        const val MIN_SAMPLES = 50
    }
}
