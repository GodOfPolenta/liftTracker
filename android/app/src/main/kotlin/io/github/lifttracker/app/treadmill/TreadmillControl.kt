// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.ftms.ControlPoint
import io.github.lifttracker.core.ftms.ControlPointResponse
import io.github.lifttracker.core.ftms.ControlPointResult
import io.github.lifttracker.core.ftms.InclinationRange
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull

/** What the app can tell a connected treadmill to do. There is deliberately no speed. */
interface TreadmillControl {
    /** Null when the machine does not accept a target incline. */
    val inclinationRange: InclinationRange?

    /** False when the machine refuses or does not answer in time. */
    suspend fun setIncline(percent: Double): Boolean

    /** The FTMS stop; false when the machine refuses or does not answer in time. */
    suspend fun stopBelt(): Boolean

    /** The FTMS start or resume, at the speed the machine chooses; false like [stopBelt]. */
    suspend fun startBelt(): Boolean
}

/**
 * The FTMS control point of one connection: a new connection needs a new instance, so that
 * control is requested again. [responses] must already be subscribed to the indications.
 */
class FtmsControl(
    override val inclinationRange: InclinationRange?,
    private val responses: Flow<ControlPointResponse>,
    private val write: suspend (ByteArray) -> Unit,
) : TreadmillControl {
    private val incline = Mutex()
    private var granted = false

    override suspend fun setIncline(percent: Double): Boolean =
        incline.withLock {
            requested() && send(ControlPoint.setTargetInclination(percent))
        }

    /** Does not wait behind an incline command still unanswered. */
    override suspend fun stopBelt(): Boolean = sendOrAskAgain(ControlPoint.stop())

    override suspend fun startBelt(): Boolean = sendOrAskAgain(ControlPoint.startOrResume())

    private suspend fun sendOrAskAgain(request: ByteArray): Boolean {
        if (requested() && send(request)) return true
        // Refused because control was lost in the meantime: ask again, once.
        return !granted && requested() && send(request)
    }

    /** Asks for control when first needed. */
    private suspend fun requested(): Boolean {
        if (!granted) granted = send(ControlPoint.requestControl())
        return granted
    }

    @Suppress("TooGenericExceptionCaught", "SwallowedException")
    private suspend fun send(request: ByteArray): Boolean {
        val op = request[0].toInt()
        val result =
            try {
                withTimeoutOrNull(TIMEOUT_MS) {
                    coroutineScope {
                        // Listening before writing, so that a quick answer is not missed.
                        val answer =
                            async(start = CoroutineStart.UNDISPATCHED) { responses.first { it.requestOp == op } }
                        write(request)
                        answer.await().result
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // The BLE stack throws many types; all of them mean the command did not arrive.
                null
            }
        if (result == ControlPointResult.CONTROL_NOT_PERMITTED) granted = false
        return result == ControlPointResult.SUCCESS
    }

    companion object {
        const val TIMEOUT_MS = 5_000L
    }
}
