// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * The 5 s between the tick of the recorded set and the end of everything, in which the set can
 * be unticked (docs/treadmill.md, "One press to end"). The caller checks whose set it is.
 */
class SessionEnding(
    private val scope: CoroutineScope,
    private val onPending: (Boolean) -> Unit,
    /** [onDue] gets the time of the tick, on the monotonic clock. */
    private val onDue: (pressedMs: Long) -> Unit,
) {
    private var pending: Pair<SetRef, Job>? = null

    /** A repeated tick of the set already waiting changes nothing. */
    fun tick(
        ref: SetRef,
        pressedMs: Long,
    ) {
        if (pending?.first == ref) return
        cancel()
        val job =
            scope.launch {
                delay(GRACE_MS)
                pending = null
                onPending(false)
                onDue(pressedMs)
            }
        pending = ref to job
        onPending(true)
    }

    fun untick(ref: SetRef) {
        if (pending?.first == ref) cancel()
    }

    /** The waiting tick is dropped unless it is of [ref]. */
    fun keepOnly(ref: SetRef?) {
        if (pending?.first != ref) cancel()
    }

    fun cancel() {
        val job = pending?.second ?: return
        pending = null
        job.cancel()
        onPending(false)
    }

    companion object {
        const val GRACE_MS = 5_000L
    }
}
