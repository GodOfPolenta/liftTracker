// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.util.Log
import io.github.lifttracker.core.watch.SetToMeasure
import kotlinx.serialization.json.put

/** What the measuring does, to find out why a set was not measured: `adb logcat -s lifttracker-motion`. */
class MotionLog(
    private val periodMs: Long,
) {
    private var set: String? = null
    private var samples = 0

    fun setToDo(next: SetToMeasure?) {
        if (next?.id == set) return
        set = next?.id
        WearTestMode.log?.event("set") {
            put("set", next?.id)
            put("reps", next?.reps)
        }
        write(if (next == null) "no set to measure" else "set ${next.id.takeLast(ID_LENGTH)}, reps ${next.reps}")
    }

    fun sensors(state: String) {
        samples = 0
        write("sensors $state")
        WearTestMode.log?.run {
            motionStop()
            event("sensors") { put("state", state) }
        }
    }

    fun pushes(
        setId: String,
        reps: Int,
        found: Int,
    ) {
        write("$found pushes for $reps reps")
        WearTestMode.log?.event("pushes") {
            put("set", setId)
            put("reps", reps)
            put("found", found)
        }
    }

    /** An acceleration and a rotation in [values], at [ns] since boot, the rotation measured at [gyroNs]. */
    fun sample(
        ns: Long,
        gyroNs: Long,
        values: DoubleArray,
    ) {
        samples++
        WearTestMode.log?.motion(ns, gyroNs, values)
    }

    /** Once per period; writes only a period with samples missing. */
    fun tick() {
        if (samples < MIN_SAMPLES) {
            write("only $samples samples in $periodMs ms")
            WearTestMode.log?.event("gap") {
                put("samples", samples)
                put("period_ms", periodMs)
            }
        }
        samples = 0
    }

    private fun write(line: String) {
        Log.i(TAG, line)
    }

    private companion object {
        const val TAG = "lifttracker-motion"

        /** The end of the id: the start of a UUIDv7 is its time, the same for sets made together. */
        const val ID_LENGTH = 6

        /** Of the 100 expected in 2 s; the meter needs 25 a second. */
        const val MIN_SAMPLES = 50
    }
}
