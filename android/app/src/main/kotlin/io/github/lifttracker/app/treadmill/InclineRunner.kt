// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.HeartRange
import io.github.lifttracker.core.cardio.InclineControl
import io.github.lifttracker.core.cardio.InclineInput
import io.github.lifttracker.core.cardio.InclineOff
import io.github.lifttracker.core.cardio.InclineStatus
import io.github.lifttracker.core.cardio.SilenceWarning
import io.github.lifttracker.core.ftms.InclinationRange
import io.github.lifttracker.core.testlog.TestLog
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.serialization.json.put

/** Tells the runner that the heart rate has been missing, and takes it back. */
interface HeartWarningSink {
    fun warn(warning: SilenceWarning)

    fun clear()
}

object NoHeartWarning : HeartWarningSink {
    override fun warn(warning: SilenceWarning) = Unit

    override fun clear() = Unit
}

/** Sends what [InclineControl] asks for. Turning it off cancels what is not sent yet and sends nothing. */
class InclineRunner(
    private val scope: CoroutineScope,
    /** Called after the answer to a command. */
    private val onAnswer: () -> Unit,
    private val testLog: () -> TestLog? = { null },
    private val warnings: HeartWarningSink = NoHeartWarning,
) {
    private var control: InclineControl? = null
    private var command: Job? = null
    private var warningShown = false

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
        clearWarning()
        control = InclineControl(machine, range).also { it.turnOn(atMs) }
    }

    fun turnOff(reason: InclineOff? = null) {
        command?.cancel()
        command = null
        control?.turnOff(reason)
        clearWarning()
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
        active.takeWarning()?.let {
            warningShown = true
            warnings.warn(it)
        }
        if (!active.silenceWarned) clearWarning()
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
                if (!active.isOn) clearWarning()
                onAnswer()
            }
    }

    private fun clearWarning() {
        if (!warningShown) return
        warningShown = false
        warnings.clear()
    }

    private companion object {
        const val NANOS_PER_MS = 1_000_000L
    }
}
