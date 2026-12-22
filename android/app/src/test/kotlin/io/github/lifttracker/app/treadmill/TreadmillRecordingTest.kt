// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.ftms.TreadmillData
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.time.Instant
import java.time.ZoneOffset

@OptIn(ExperimentalCoroutinesApi::class)
class TreadmillRecordingTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val store by lazy { CardioStore(folder.root) }
    private val link = FakeLink()
    private var services = 0
    private val start = Instant.parse("2026-12-22T10:00:00Z")

    private fun TestScope.recording() =
        TreadmillRecording(
            scope = backgroundScope,
            store = store,
            clock =
                TreadmillClock(
                    elapsedMs = { currentTime },
                    now = { start.plusMillis(currentTime) },
                    zone = { ZoneOffset.UTC },
                ),
            onRecordingStarted = { services++ },
        )

    private fun TestScope.started(): TreadmillRecording {
        val recording = recording()
        recording.connect(link)
        runCurrent()
        recording.start("Treadmill")
        return recording
    }

    private fun send(distance: Int) = link.onData(TreadmillData(speedMps = 2.0, totalDistanceM = distance))

    @Test
    fun `stop keeps the session until the user saves it`() =
        runTest {
            val recording = started()
            send(0)
            advanceTimeBy(10_000)
            send(20)
            advanceTimeBy(5_000)
            recording.stop()

            val finished = recording.state.value.finished!!
            assertEquals(15L, finished.summary.durationS)
            assertEquals(20.0, finished.summary.distanceM!!, 0.0)
            assertEquals(TreadmillPhase.CONNECTED, recording.state.value.phase)
            assertEquals(1, services)
            assertEquals(0, store.sessions().size)
            // A new process still offers it.
            assertNotNull(recording().state.value.finished)

            recording.save()
            assertNull(recording.state.value.finished)
            assertEquals(listOf(finished.id), store.sessions().map { it.header.id })
        }

    @Test
    fun `discard removes the session`() =
        runTest {
            val recording = started()
            send(0)
            recording.stop()
            recording.discard()

            assertNull(recording.state.value.finished)
            assertNull(store.draft())
            assertEquals(0, store.sessions().size)
        }

    @Test
    fun `a session without any reading is not kept`() =
        runTest {
            val recording = started()
            recording.stop()

            assertNull(recording.state.value.finished)
            assertEquals(TreadmillNotice.NOTHING_RECORDED, recording.state.value.notice)
        }

    @Test
    fun `a dropped link is connected again and the session goes on`() =
        runTest {
            val recording = started()
            send(0)
            link.drop()
            runCurrent()
            assertEquals(true, recording.state.value.reconnecting)
            advanceTimeBy(TreadmillRecording.RETRY_MS + 1)
            assertEquals(false, recording.state.value.reconnecting)
            send(100)
            advanceTimeBy(TreadmillRecording.RECONNECT_LIMIT_MS)

            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            assertEquals(100.0, recording.state.value.live.distanceM!!, 0.0)
        }

    @Test
    fun `after two minutes without a link the session ends at the last reading`() =
        runTest {
            val recording = started()
            advanceTimeBy(20_000)
            send(0)
            link.reachable = false
            link.drop()
            advanceTimeBy(TreadmillRecording.RECONNECT_LIMIT_MS - 1)
            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            advanceTimeBy(2)

            assertEquals(TreadmillPhase.IDLE, recording.state.value.phase)
            assertEquals(TreadmillNotice.LINK_LOST, recording.state.value.notice)
            assertEquals(
                20L,
                recording.state.value.finished!!
                    .summary.durationS,
            )
        }

    @Test
    fun `a connection attempt that times out is tried again`() =
        runTest {
            val recording = started()
            send(0)
            link.timeouts = 1
            link.drop()
            advanceTimeBy(3 * TreadmillRecording.RETRY_MS)

            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            assertEquals(false, recording.state.value.reconnecting)
        }

    @Test
    fun `a failed first connection is reported`() =
        runTest {
            link.reachable = false
            val recording = recording()
            recording.connect(link)
            runCurrent()

            assertEquals(TreadmillPhase.IDLE, recording.state.value.phase)
            assertEquals(TreadmillNotice.CONNECTION_FAILED, recording.state.value.notice)
        }

    private class FakeLink : TreadmillLink {
        override val name = "Treadmill"
        var reachable = true
        var timeouts = 0
        lateinit var onData: (TreadmillData) -> Unit
        private var dropped = CompletableDeferred<Unit>()

        fun drop() {
            dropped.complete(Unit)
        }

        override suspend fun run(
            onConnected: () -> Unit,
            onData: (TreadmillData) -> Unit,
        ) {
            if (timeouts > 0) {
                timeouts--
                withTimeout(1) { CompletableDeferred<Unit>().await() }
            }
            check(reachable) { "out of range" }
            dropped = CompletableDeferred()
            this.onData = onData
            onConnected()
            dropped.await()
        }
    }
}
