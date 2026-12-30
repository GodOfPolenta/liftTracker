// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class DistanceFeedTest {
    private val ref = SetRef("w", "s")

    @Test
    fun `the distance is told every ten seconds during a session only`() =
        runTest {
            val state = MutableStateFlow(TreadmillState())
            var metres = 0.0
            val told = mutableListOf<Double?>()
            val job = launch { feedDistance(state, { RecordedDistance(ref, metres) }, { told += it?.metres }) }
            advanceTimeBy(60_000)
            assertEquals(listOf<Double?>(null), told)

            state.value = TreadmillState(startedAtMs = 1L)
            runCurrent()
            metres = 25.0
            // Other changes of the state do not tell it sooner.
            state.value = state.value.copy(reconnecting = true)
            advanceTimeBy(9_999)
            assertEquals(listOf(null, 0.0), told)
            advanceTimeBy(2)
            assertEquals(listOf(null, 0.0, 25.0), told)

            state.value = TreadmillState()
            advanceTimeBy(60_000)
            assertEquals(listOf(null, 0.0, 25.0, null), told)
            job.cancel()
        }

    @Test
    fun `treadmillRecording says when the session began`() {
        val set = SetRef("w", "s")
        assertEquals(
            """{"workout":"w","set":"s","started_ms":1797955000000}""",
            recordedSetJson(set, 1_797_955_000_000),
        )
        assertEquals("", recordedSetJson(null, 5L))
    }
}
