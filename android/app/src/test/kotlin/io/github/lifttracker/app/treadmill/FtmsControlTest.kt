// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.ftms.ControlPoint
import io.github.lifttracker.core.ftms.ControlPointResponse
import io.github.lifttracker.core.ftms.ControlPointResult
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class FtmsControlTest {
    private val responses = MutableSharedFlow<ControlPointResponse>(extraBufferCapacity = 16)

    /** Opcodes written. */
    private val written = mutableListOf<Int>()

    /** Result per opcode; no answer for a missing one. */
    private val answers =
        mutableMapOf(
            ControlPoint.OP_REQUEST_CONTROL to ControlPointResult.SUCCESS,
            ControlPoint.OP_SET_TARGET_INCLINATION to ControlPointResult.SUCCESS,
            ControlPoint.OP_STOP_OR_PAUSE to ControlPointResult.SUCCESS,
        )

    private val control =
        FtmsControl(null, responses) { request ->
            val op = request[0].toInt()
            written += op
            answers[op]?.let { responses.tryEmit(ControlPointResponse(op, it)) }
        }

    @Test
    fun `control is requested once, when first needed`() =
        runTest {
            assertEquals(emptyList<Int>(), written)
            assertTrue(control.setIncline(2.0))
            assertTrue(control.setIncline(3.0))
            assertEquals(listOf(0, 3, 3), written)
        }

    @Test
    fun `without control nothing else is sent`() =
        runTest {
            answers[ControlPoint.OP_REQUEST_CONTROL] = ControlPointResult.OPERATION_FAILED
            assertFalse(control.setIncline(2.0))
            assertEquals(listOf(0), written)
        }

    @Test
    fun `no answer within 5 seconds is a failure`() =
        runTest {
            answers.remove(ControlPoint.OP_SET_TARGET_INCLINATION)
            assertFalse(control.setIncline(2.0))
            assertEquals(FtmsControl.TIMEOUT_MS, currentTime)
        }

    @Test
    fun `control lost is requested again`() =
        runTest {
            answers[ControlPoint.OP_SET_TARGET_INCLINATION] = ControlPointResult.CONTROL_NOT_PERMITTED
            assertFalse(control.setIncline(2.0))
            answers[ControlPoint.OP_SET_TARGET_INCLINATION] = ControlPointResult.SUCCESS
            assertTrue(control.setIncline(2.0))
            assertEquals(listOf(0, 3, 0, 3), written)
        }

    @Test
    fun `stop does not wait behind an unanswered incline`() =
        runTest {
            answers.remove(ControlPoint.OP_SET_TARGET_INCLINATION)
            val incline = async { control.setIncline(2.0) }
            runCurrent()
            assertTrue(control.stopBelt())
            assertEquals(listOf(0, 3, 8), written)
            advanceTimeBy(FtmsControl.TIMEOUT_MS + 1)
            assertFalse(incline.await())
        }

    @Test
    fun `start asks for control and is sent`() =
        runTest {
            answers[ControlPoint.OP_START_OR_RESUME] = ControlPointResult.SUCCESS
            assertTrue(control.startBelt())
            assertEquals(listOf(0, 7), written)
        }

    @Test
    fun `a start refused because control was lost is sent once more`() =
        runTest {
            answers[ControlPoint.OP_START_OR_RESUME] = ControlPointResult.CONTROL_NOT_PERMITTED
            assertFalse(control.startBelt())
            assertEquals(listOf(0, 7, 0, 7), written)
        }
}
