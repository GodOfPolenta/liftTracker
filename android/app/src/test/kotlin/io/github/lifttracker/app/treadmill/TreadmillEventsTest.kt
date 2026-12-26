// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.ftms.InclinationRange
import io.github.lifttracker.core.ftms.TreadmillData
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.time.Instant
import java.time.ZoneOffset

private const val STARTED = "treadmill.started"
private const val STOPPED = "treadmill.stopped"

/** The events of the belt for home automations (docs/automations.md). */
@OptIn(ExperimentalCoroutinesApi::class)
@Suppress("TooManyFunctions")
class TreadmillEventsTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val link = FakeLink(FakeControl())
    private val events = mutableListOf<String>()
    private var speed: Double? = 0.0

    private fun TestScope.connected(): TreadmillRecording {
        val recording =
            TreadmillRecording(
                scope = backgroundScope,
                store = CardioStore(folder.root),
                clock =
                    TreadmillClock(
                        elapsedMs = { currentTime },
                        now = { Instant.parse("2026-12-22T10:00:00Z").plusMillis(currentTime) },
                        zone = { ZoneOffset.UTC },
                    ),
                onRecordingStarted = {},
                outputs = TreadmillOutputs(onEvent = { events += it }),
            )
        recording.connect(link)
        runCurrent()
        return recording
    }

    /** One notification a second, unless [speed] is null, then the tick of that second. */
    private fun TestScope.run(seconds: Int) {
        repeat(seconds) {
            speed?.let { link.send(TreadmillData(speedMps = it, totalDistanceM = 0)) }
            advanceTimeBy(1_000)
            runCurrent()
        }
    }

    /** A session, with the belt moving. */
    private fun TestScope.recording(): TreadmillRecording {
        val recording = connected()
        speed = 2.0
        run(20)
        assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
        return recording
    }

    @Test
    fun `started is sent once, as soon as the belt moves`() =
        runTest {
            connected()
            run(5)
            assertEquals(emptyList<String>(), events)
            speed = 2.0
            run(1)
            assertEquals(listOf(STARTED), events)
            run(20)

            assertEquals(listOf(STARTED), events)
        }

    @Test
    fun `a short stop within a session sends nothing`() =
        runTest {
            recording()
            speed = 0.0
            run(60)
            speed = 2.0
            run(10)

            assertEquals(listOf(STARTED), events)
        }

    private fun onePress(leftScreen: Boolean) =
        runTest {
            val recording = recording()
            if (leftScreen) recording.disconnect()
            recording.endNow()
            run(5)
            assertEquals(listOf(STARTED), events)
            speed = 0.0
            run(1)

            assertEquals(listOf(STARTED, STOPPED), events)
            val phase = if (leftScreen) TreadmillPhase.IDLE else TreadmillPhase.CONNECTED
            assertEquals(phase, recording.state.value.phase)
            run(10)
            assertEquals(listOf(STARTED, STOPPED), events)
        }

    @Test
    fun `after one press stopped waits for the belt to be still`() = onePress(leftScreen = false)

    @Test
    fun `stopped is sent before the link of a screen left is dropped`() = onePress(leftScreen = true)

    @Test
    fun `one press with a still belt sends stopped at once, with the screen left`() =
        runTest {
            val recording = recording()
            speed = 0.0
            run(3)
            recording.disconnect()
            recording.endNow()
            runCurrent()

            assertEquals(TreadmillPhase.IDLE, recording.state.value.phase)
            assertEquals(listOf(STARTED, STOPPED), events)
        }

    @Test
    fun `the automatic end with the screen left sends stopped`() =
        runTest {
            val recording = recording()
            recording.disconnect()
            speed = 0.0
            run(179)
            assertEquals(listOf(STARTED), events)
            run(5)

            assertEquals(TreadmillPhase.IDLE, recording.state.value.phase)
            assertEquals(listOf(STARTED, STOPPED), events)
        }

    @Test
    fun `ending only the recording sends stopped when the belt is still later`() =
        runTest {
            val recording = recording()
            recording.stop()
            run(10)
            assertEquals(listOf(STARTED), events)
            speed = 0.0
            run(1)

            assertEquals(listOf(STARTED, STOPPED), events)
        }

    @Test
    fun `a link lost during a session and never back sends no stopped`() =
        runTest {
            val recording = recording()
            speed = 0.0
            run(3)
            link.reachable = false
            link.drop()
            speed = null
            run(130)

            assertEquals(TreadmillPhase.IDLE, recording.state.value.phase)
            assertEquals(listOf(STARTED), events)
        }

    @Test
    fun `ending without a link sends no stopped`() =
        runTest {
            val recording = recording()
            speed = 0.0
            run(3)
            link.reachable = false
            link.drop()
            run(1)
            recording.stop()
            runCurrent()

            assertEquals(listOf(STARTED), events)
        }

    @Test
    fun `a link back within the session goes on where it was`() =
        runTest {
            val recording = recording()
            link.drop()
            speed = null
            run(10)
            speed = 0.0
            run(2)
            assertEquals(listOf(STARTED), events)
            recording.stop()
            runCurrent()

            assertEquals(listOf(STARTED, STOPPED), events)
        }

    @Test
    fun `a speed too old is not taken for a still belt`() =
        runTest {
            val recording = recording()
            speed = 0.0
            run(3)
            speed = null
            run(10)
            recording.stop()
            runCurrent()

            assertEquals(listOf(STARTED), events)
        }

    @Test
    fun `a second walk on the same connection sends started again`() =
        runTest {
            val recording = recording()
            recording.endNow()
            speed = 0.0
            run(2)
            speed = 2.0
            run(5)

            assertEquals(listOf(STARTED, STOPPED, STARTED), events)
        }

    private class FakeControl : TreadmillControl {
        override val inclinationRange = InclinationRange(0.0, 15.0, 0.5)

        override suspend fun setIncline(percent: Double): Boolean = true

        override suspend fun stopBelt(): Boolean = true

        override suspend fun startBelt(): Boolean = true
    }

    private class FakeLink(
        override val control: TreadmillControl,
    ) : TreadmillLink {
        override val name = "Treadmill"
        override val id = "treadmill"
        var reachable = true
        private var onData: ((TreadmillData) -> Unit)? = null
        private var dropped = CompletableDeferred<Unit>()

        fun send(data: TreadmillData) {
            onData?.invoke(data)
        }

        fun drop() {
            onData = null
            dropped.complete(Unit)
        }

        override suspend fun run(
            onConnected: () -> Unit,
            onData: (TreadmillData) -> Unit,
        ) {
            check(reachable) { "out of range" }
            dropped = CompletableDeferred()
            this.onData = onData
            onConnected()
            dropped.await()
        }
    }
}
