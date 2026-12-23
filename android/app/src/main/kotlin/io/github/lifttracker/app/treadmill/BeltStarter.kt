// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.BeltWatcher
import io.github.lifttracker.core.testlog.TestLog
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.put

/**
 * The countdown, the FTMS start and the wait for the belt to move (docs/treadmill.md,
 * "One press to start"). The recording itself begins with the belt, as always.
 */
class BeltStarter(
    private val scope: CoroutineScope,
    private val elapsedMs: () -> Long,
    private val testLog: () -> TestLog?,
    /** Seconds left of the countdown, or null; and whether the start was sent and the belt is awaited. */
    private val onChange: (countdown: Int?, waiting: Boolean) -> Unit,
    private val onFailed: () -> Unit,
) {
    private var job: Job? = null
    private var counting = false

    /** [ready] is asked when the countdown ends: null sends nothing. */
    fun begin(ready: () -> TreadmillControl?) {
        if (job != null) return
        counting = true
        onChange(COUNTDOWN_S, false)
        job =
            scope.launch {
                for (left in COUNTDOWN_S downTo 1) {
                    onChange(left, false)
                    delay(SECOND_MS)
                }
                counting = false
                val control = ready()
                if (control == null) {
                    end()
                    return@launch
                }
                onChange(null, true)
                val started = send(control)
                if (started) delay(MOVE_LIMIT_MS)
                end()
                onFailed()
            }
    }

    /** Only while counting: a start already sent cannot be taken back. */
    fun cancelCountdown() {
        if (counting) abort()
    }

    /** Nothing more is sent or awaited. */
    fun abort() {
        if (job == null) return
        job?.cancel()
        end()
    }

    fun seen(speedMps: Double) {
        if (speedMps >= BeltWatcher.MOVING_MPS) abort()
    }

    private fun end() {
        job = null
        counting = false
        onChange(null, false)
    }

    private suspend fun send(control: TreadmillControl): Boolean {
        val sentMs = elapsedMs()
        var result: Boolean? = null
        try {
            return control.startBelt().also { result = it }
        } finally {
            // Also when the belt moved before the answer: then there is no result.
            testLog()?.event("treadmill_command") {
                put("command", "start")
                put("value", null as Double?)
                put("result", result)
                put("answer_ms", elapsedMs() - sentMs)
            }
        }
    }

    companion object {
        const val COUNTDOWN_S = 5
        const val MOVE_LIMIT_MS = 15_000L
        private const val SECOND_MS = 1_000L
    }
}
