// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.BeltWatcher
import io.github.lifttracker.core.testlog.TestLog
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.put

/** Tells the runner that the belt may not have stopped, and takes it back. */
interface BeltWarningSink {
    fun warn()

    fun clear()
}

object NoBeltWarning : BeltWarningSink {
    override fun warn() = Unit

    override fun clear() = Unit
}

/**
 * Stops the belt and does not believe it until the speed says so (docs/treadmill.md,
 * "One press to end"). [check] and [send] are two steps so that the caller can end its
 * session in between while the link is still held for the check.
 */
class BeltStopper(
    private val scope: CoroutineScope,
    private val elapsedMs: () -> Long,
    private val testLog: () -> TestLog?,
    private val warning: BeltWarningSink,
    /** The speed of the last few seconds, or null. */
    private val freshSpeed: () -> Double?,
    private val onChange: (stopping: Boolean) -> Unit,
    /** The check is over: the belt was seen still, or not. */
    private val onResult: (still: Boolean) -> Unit,
) {
    private var active = false
    private var warned = false
    private var wait: Job? = null

    /** Numbers the checks, so that a late answer does not belong to a newer one. */
    private var round = 0

    /** False when the belt is seen still now: then nothing has to be sent. */
    fun check(): Boolean {
        val still = isStill(freshSpeed())
        if (!still && !active) {
            active = true
            onChange(true)
        }
        return !still
    }

    /** After [check] said true. A null [control] is a failure at once. */
    fun send(control: TreadmillControl?) {
        if (!active) return
        val current = ++round
        if (control == null) {
            finish(still = false)
            return
        }
        wait?.cancel()
        wait =
            scope.launch {
                val sentMs = elapsedMs()
                val stopped = control.stopBelt()
                testLog()?.event("treadmill_command") {
                    put("command", "stop")
                    put("value", null as Double?)
                    put("result", stopped)
                    put("answer_ms", elapsedMs() - sentMs)
                }
                if (!active || current != round) return@launch
                if (stopped) delay(STILL_LIMIT_MS)
                finish(still = isStill(freshSpeed()))
            }
    }

    /** A speed just reported. */
    fun seen(speedMps: Double) {
        if (!isStill(speedMps)) return
        if (active) finish(still = true)
        if (warned) {
            warned = false
            warning.clear()
            onResult(true)
        }
    }

    fun linkGone() {
        if (active) finish(still = false)
    }

    private fun isStill(speedMps: Double?) = speedMps != null && speedMps < BeltWatcher.MOVING_MPS

    private fun finish(still: Boolean) {
        active = false
        round++
        if (still && warned) warning.clear()
        if (!still) warning.warn()
        warned = !still
        onChange(false)
        onResult(still)
    }

    companion object {
        const val STILL_LIMIT_MS = 15_000L
    }
}
