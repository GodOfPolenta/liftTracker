// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.HeartRange
import io.github.lifttracker.core.cardio.InclineControl
import io.github.lifttracker.core.cardio.InclineInput
import io.github.lifttracker.core.cardio.InclineOff
import io.github.lifttracker.core.cardio.InclineStatus
import io.github.lifttracker.core.ftms.InclinationRange
import io.github.lifttracker.core.testlog.TestLog
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.serialization.json.put

/** Sends what [InclineControl] asks for. Turning it off cancels what is not sent yet and sends nothing. */
class InclineRunner(
    private val scope: CoroutineScope,
    /** Called after the answer to a command. */
    private val onAnswer: () -> Unit,
    private val testLog: () -> TestLog? = { null },
) {
    private var control: InclineControl? = null
    private var command: Job? = null

    val isOn: Boolean get() = control?.isOn == true
    val status: InclineStatus get() = control?.status ?: InclineStatus.OFF
    val offReason: InclineOff? get() = control?.offReason
    val range: HeartRange? get() = control?.range

    fun turnOn(
        machine: InclinationRange,
        range: HeartRange,
        atMs: Long,
    ) {
        command?.cancel()
        control = InclineControl(machine, range).also { it.turnOn(atMs) }
    }

    fun turnOff(reason: InclineOff? = null) {
        command?.cancel()
        command = null
        control?.turnOff(reason)
    }

    /** Forgets why it was last off, for a new session. */
    fun reset() {
        turnOff()
        control = null
    }

    fun change(range: HeartRange) {
        control?.range = range
    }

    fun tick(
        input: InclineInput,
        machine: TreadmillControl,
    ) {
        val active = control ?: return
        val target = active.tick(input)
        if (!active.isOn) command?.cancel()
        if (target == null) return
        command =
            scope.launch {
                val sentNs = System.nanoTime()
                val result = machine.setIncline(target)
                testLog()?.event("treadmill_command") {
                    put("command", "incline")
                    put("value", target)
                    put("result", result)
                    put("answer_ms", (System.nanoTime() - sentNs) / NANOS_PER_MS)
                }
                active.commandResult(result)
                onAnswer()
            }
    }

    private companion object {
        const val NANOS_PER_MS = 1_000_000L
    }
}
