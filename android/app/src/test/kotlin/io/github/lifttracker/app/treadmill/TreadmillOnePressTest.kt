// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.ftms.InclinationRange
import io.github.lifttracker.core.ftms.MachineData
import io.github.lifttracker.core.watch.EventQueue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.time.Instant
import java.time.ZoneOffset

private const val WORKOUT = "0190b3a0-0000-7000-8000-000000000001"
private const val SET = "0190b3a0-0000-7000-8000-000000000002"
private const val OTHER = "0190b3a0-0000-7000-8000-000000000003"

/** One press to start and one press to end (docs/treadmill.md). */
@OptIn(ExperimentalCoroutinesApi::class)
@Suppress("TooManyFunctions", "LargeClass")
class TreadmillOnePressTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val store by lazy { CardioStore(folder.root) }
    private val control = FakeControl()
    private val link = FakeLink(control)
    private val handoff = TreadmillHandoff(MemoryKeyValues())
    private val set = SetRef(WORKOUT, SET)
    private val other = SetRef(WORKOUT, OTHER)
    private val start = Instant.parse("2026-12-22T10:00:00Z")
    private var speed: Double? = 0.0
    private var metres = 0
    private var warnings = 0
    private var cleared = 0
    private val saved = mutableListOf<Boolean>()

    /** What the recording answered at each call of `onRecordedSet`. */
    private val told = mutableListOf<SetRef?>()
    private lateinit var current: TreadmillRecording

    private fun TestScope.connected(): TreadmillRecording {
        val recording =
            TreadmillRecording(
                scope = backgroundScope,
                store = store,
                clock =
                    TreadmillClock(
                        elapsedMs = { currentTime },
                        now = { start.plusMillis(currentTime) },
                        zone = { ZoneOffset.UTC },
                    ),
                onRecordingStarted = {},
                handoff = handoff,
                outputs =
                    TreadmillOutputs(
                        belt =
                            object : BeltWarningSink {
                                override fun warn() {
                                    warnings++
                                }

                                override fun clear() {
                                    cleared++
                                }
                            },
                        onSaved = { saved += it },
                        onRecordedSet = { told += current.recordedSet() },
                    ),
            )
        current = recording
        recording.connect(link)
        runCurrent()
        return recording
    }

    /** One notification a second, unless [speed] is null, then the tick of that second. */
    private fun TestScope.run(seconds: Int) {
        repeat(seconds) {
            speed?.let {
                metres += it.toInt()
                link.send(MachineData(speedMps = it, totalDistanceM = metres))
            }
            advanceTimeBy(1_000)
            runCurrent()
        }
    }

    /** A session of the set, with the belt moving. */
    private fun TestScope.recording(): TreadmillRecording {
        val recording = connected()
        recording.openForSet(set)
        speed = 2.0
        run(20)
        assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
        return recording
    }

    private fun session() = store.sessions().single().header

    @Test
    fun `one press saves, fills the set and stops the belt`() =
        runTest {
            val recording = recording()
            val filled = mutableListOf<Unit>()
            backgroundScope.launch { recording.filledSet.collect { filled += it } }
            runCurrent()
            recording.endNow()
            runCurrent()

            assertEquals(1, control.stops)
            assertNull(recording.state.value.finished)
            assertEquals(listOf(true), saved)
            assertEquals(1, filled.size)
            assertTrue(handoff.take().contains("\"set\":\"$SET\""))
            assertTrue(recording.state.value.stoppingBelt)
            speed = 0.0
            run(1)
            assertFalse(recording.state.value.stoppingBelt)
            run(30)
            assertEquals(0, warnings)
        }

    @Test
    fun `the recorded set is told when a session of a set starts and once when one press saves it`() =
        runTest {
            val recording = recording()
            assertEquals(listOf<SetRef?>(set), told)
            recording.openForSet(set)
            assertEquals(1, told.size)
            recording.endNow()
            runCurrent()

            assertEquals(listOf(set, null), told)
        }

    @Test
    fun `a running session bound to a set, moved to another and stopped is told each time`() =
        runTest {
            val recording = connected()
            speed = 2.0
            run(10)
            assertTrue(told.isEmpty())
            recording.openForSet(set)
            recording.openForSet(other)
            recording.stop()
            recording.discard()

            assertEquals(listOf(set, other, null), told)
        }

    @Test
    fun `a session that leaves nothing is told`() =
        runTest {
            val recording = connected()
            recording.openForSet(set)
            recording.start("Treadmill")
            recording.stop()

            assertEquals(TreadmillNotice.NOTHING_RECORDED, recording.state.value.notice)
            assertEquals(listOf(set, null), told)
        }

    @Test
    fun `any other set never touches the belt`() =
        runTest {
            val recording = recording()
            recording.setDone(other)
            run(10)

            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            assertFalse(recording.state.value.ending)
            assertEquals(0, control.stops)
        }

    @Test
    fun `a session of no set ignores every tick`() =
        runTest {
            val recording = connected()
            speed = 2.0
            run(10)
            assertNull(recording.recordedSet())
            recording.setDone(set)
            run(10)
            assertEquals(0, control.stops)
        }

    @Test
    fun `a tick ends everything after 5 seconds, cut at the tick`() =
        runTest {
            val recording = recording()
            val tickedMs = currentTime
            recording.setDone(set)
            assertTrue(recording.state.value.ending)
            run(3)
            // Repeated: the timer goes on.
            recording.setDone(set)
            assertEquals(0, control.stops)
            assertEquals(set, recording.recordedSet())
            run(3)

            assertEquals(1, control.stops)
            val header = session()
            assertEquals(start.plusMillis(tickedMs), header.endedAt)
            assertEquals(
                "{\"workout\":\"$WORKOUT\",\"set\":\"$SET\"}",
                recordedSetJson(set),
            )
            assertEquals("", recordedSetJson(recording.recordedSet()))
        }

    @Test
    fun `unticked within 5 seconds the session goes on without a trace`() =
        runTest {
            val recording = recording()
            recording.setDone(set)
            run(3)
            recording.setUndone(other)
            assertTrue(recording.state.value.ending)
            recording.setUndone(set)
            run(10)

            assertFalse(recording.state.value.ending)
            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            assertEquals(0, control.stops)
            assertEquals(0, store.sessions().size)
        }

    @Test
    fun `a session that ends another way drops the waiting tick`() =
        runTest {
            val recording = recording()
            recording.setDone(set)
            recording.stop()
            run(10)

            assertFalse(recording.state.value.ending)
            assertNotNull(recording.state.value.finished)
            assertEquals(0, control.stops)
        }

    @Test
    fun `ticks of the watch, late and repeated ones included`() =
        runTest {
            val recording = recording()
            val ticks = WatchSetTicks(recording) { start.plusMillis(currentTime) }
            val now = { start.plusMillis(currentTime).toEpochMilli() }

            ticks.receive(EventQueue().done(WORKOUT, SET, null, null, now() - 31_000).message("w"))
            run(10)
            assertEquals(0, control.stops)

            val done = EventQueue(nextSeq = 5).done(WORKOUT, SET, null, null, now())
            ticks.receive(done.message("w"))
            run(2)
            val undone = done.undo(WORKOUT, SET, now())
            ticks.receive(undone.message("w"))
            ticks.receive(done.message("w"))
            ticks.receive(undone.message("w"))
            run(10)
            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            assertEquals(0, control.stops)

            val pressedMs = currentTime - 2_000
            val again = undone.done(WORKOUT, SET, null, null, now() - 2_000)
            ticks.receive(again.message("w"))
            run(6)
            assertEquals(1, control.stops)
            assertEquals(start.plusMillis(pressedMs), session().endedAt)
        }

    @Test
    fun `a belt seen still is sent nothing`() =
        runTest {
            val recording = recording()
            speed = 0.0
            run(3)
            recording.endNow()
            run(20)

            assertEquals(0, control.stops)
            assertFalse(recording.state.value.stoppingBelt)
            assertEquals(0, warnings)
            assertEquals(1, store.sessions().size)
        }

    @Test
    fun `a refused stop warns at once and the session is saved`() =
        runTest {
            val recording = recording()
            control.accepts = false
            recording.endNow()
            runCurrent()

            assertEquals(1, warnings)
            assertEquals(TreadmillNotice.STOP_FAILED, recording.state.value.notice)
            assertEquals(1, store.sessions().size)
        }

    @Test
    fun `no answer warns`() =
        runTest {
            val recording = recording()
            control.answers = false
            recording.endNow()
            run(6)

            assertEquals(1, warnings)
            assertEquals(TreadmillNotice.STOP_FAILED, recording.state.value.notice)
        }

    @Test
    fun `a belt still moving after 15 seconds warns, and seen still it is taken back`() =
        runTest {
            val recording = recording()
            recording.endNow()
            run(14)
            assertEquals(0, warnings)
            run(2)
            assertEquals(1, warnings)
            assertEquals(TreadmillNotice.STOP_FAILED, recording.state.value.notice)
            assertEquals(TreadmillPhase.CONNECTED, recording.state.value.phase)

            speed = 0.0
            run(1)
            assertEquals(1, cleared)
            assertNull(recording.state.value.notice)
        }

    @Test
    fun `without a fresh speed after the stop it warns`() =
        runTest {
            val recording = recording()
            recording.endNow()
            speed = null
            run(16)

            assertEquals(1, warnings)
        }

    @Test
    fun `without a link it warns at once and ends at the press`() =
        runTest {
            val recording = recording()
            link.reachable = false
            link.drop()
            speed = null
            run(2)
            val pressedMs = currentTime
            recording.endNow()
            runCurrent()

            assertEquals(1, warnings)
            assertEquals(0, control.stops)
            assertEquals(start.plusMillis(pressedMs), session().endedAt)
            assertEquals(TreadmillPhase.IDLE, recording.state.value.phase)
            assertEquals(TreadmillNotice.STOP_FAILED, recording.state.value.notice)
        }

    @Test
    fun `the link is kept until the stop is checked, with the screen left`() =
        runTest {
            val recording = recording()
            recording.disconnect()
            recording.endNow()
            run(5)
            assertEquals(TreadmillPhase.CONNECTED, recording.state.value.phase)
            assertTrue(recording.state.value.stoppingBelt)
            speed = 0.0
            run(1)

            assertEquals(TreadmillPhase.IDLE, recording.state.value.phase)
            assertEquals(0, warnings)
        }

    @Test
    fun `coming back during the check keeps the link, leaving again drops it after`() =
        runTest {
            val recording = recording()
            recording.disconnect()
            recording.endNow()
            recording.entered()
            run(16)
            assertEquals(TreadmillPhase.CONNECTED, recording.state.value.phase)

            speed = 0.0
            run(2)
            speed = 2.0
            run(5)
            recording.endNow()
            recording.disconnect()
            run(16)
            assertEquals(TreadmillPhase.IDLE, recording.state.value.phase)
            assertEquals(TreadmillNotice.STOP_FAILED, recording.state.value.notice)
        }

    @Test
    fun `a link lost during the check warns`() =
        runTest {
            val recording = recording()
            recording.endNow()
            run(2)
            link.drop()
            runCurrent()

            assertEquals(1, warnings)
            assertFalse(recording.state.value.stoppingBelt)
            assertEquals(TreadmillNotice.STOP_FAILED, recording.state.value.notice)
        }

    @Test
    fun `a slowing belt starts no new session`() =
        runTest {
            val recording = recording()
            recording.endNow()
            run(12)
            recording.start("Treadmill")
            assertEquals(TreadmillPhase.CONNECTED, recording.state.value.phase)
            run(10)
            assertEquals(TreadmillPhase.CONNECTED, recording.state.value.phase)
            speed = 0.0
            run(2)
            speed = 2.0
            run(5)
            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
        }

    private fun TestScope.still(): TreadmillRecording {
        val recording = connected()
        recording.openForSet(set)
        speed = 0.0
        run(2)
        return recording
    }

    @Test
    fun `the start is sent after the countdown and the session begins with the belt`() =
        runTest {
            val recording = still()
            recording.startBelt("Treadmill")
            assertEquals(5, recording.state.value.startCountdown)
            run(4)
            assertEquals(0, control.starts)
            run(2)
            assertEquals(1, control.starts)
            assertNull(recording.state.value.startCountdown)
            speed = 1.0
            run(5)

            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            assertEquals(set, recording.recordedSet())
            run(20)
            assertNull(recording.state.value.notice)
        }

    private fun cancelled(cancel: TestScope.(TreadmillRecording) -> Unit) =
        runTest {
            val recording = still()
            recording.startBelt("Treadmill")
            run(3)
            cancel(recording)
            runCurrent()
            run(30)

            assertEquals(0, control.starts)
            assertNull(recording.state.value.startCountdown)
        }

    @Test
    fun `cancel sends nothing`() = cancelled { it.cancelStart() }

    @Test
    fun `leaving the screen sends nothing`() = cancelled { it.disconnect() }

    @Test
    fun `a lost link sends nothing`() = cancelled { link.drop() }

    @Test
    fun `a belt that starts moving sends nothing`() =
        cancelled {
            speed = 1.0
            run(1)
            speed = 0.0
        }

    @Test
    fun `stopping the belt during the countdown sends no start`() = cancelled { it.stopBelt() }

    @Test
    fun `nothing is sent for a belt that is moving or a session waiting`() =
        runTest {
            val recording = connected()
            recording.startBelt("Treadmill")
            speed = 2.0
            run(1)
            recording.startBelt("Treadmill")
            assertNull(recording.state.value.startCountdown)
            run(10)
            recording.stop()
            speed = 0.0
            run(2)
            recording.startBelt("Treadmill")
            run(10)

            assertEquals(0, control.starts)
        }

    @Test
    fun `a belt started just before leaving the screen is recorded`() =
        runTest {
            val recording = still()
            recording.startBelt("Treadmill")
            run(6)
            recording.disconnect()
            speed = 1.0
            run(5)

            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            assertEquals(set, recording.recordedSet())
        }

    @Test
    fun `the link is dropped when the belt never moves after leaving the screen`() =
        runTest {
            val recording = still()
            recording.startBelt("Treadmill")
            run(6)
            recording.disconnect()
            run(10)
            assertEquals(TreadmillPhase.CONNECTED, recording.state.value.phase)
            run(8)
            assertEquals(TreadmillPhase.IDLE, recording.state.value.phase)
        }

    @Test
    fun `a refused start says so`() =
        runTest {
            val recording = still()
            control.accepts = false
            recording.startBelt("Treadmill")
            run(6)

            assertEquals(TreadmillNotice.START_FAILED, recording.state.value.notice)
            // From the console the recording still begins by itself.
            speed = 1.0
            run(5)
            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            assertNull(recording.state.value.notice)
        }

    @Test
    fun `an unanswered start and a belt that does not move say so`() =
        runTest {
            val recording = still()
            control.answers = false
            recording.startBelt("Treadmill")
            run(11)
            assertEquals(TreadmillNotice.START_FAILED, recording.state.value.notice)

            control.answers = true
            recording.startBelt("Treadmill")
            run(19)
            assertNull(recording.state.value.notice)
            run(3)
            assertEquals(TreadmillNotice.START_FAILED, recording.state.value.notice)
        }

    private class FakeControl : TreadmillControl {
        override val inclinationRange = InclinationRange(0.0, 15.0, 0.5)
        var accepts = true
        var answers = true
        var stops = 0
        var starts = 0

        override suspend fun setIncline(percent: Double): Boolean = true

        override suspend fun stopBelt(): Boolean {
            stops++
            return answer()
        }

        override suspend fun startBelt(): Boolean {
            starts++
            return answer()
        }

        /** Like the real one: without an answer it is false after 5 s. */
        private suspend fun answer(): Boolean {
            if (answers) return accepts
            kotlinx.coroutines.withTimeoutOrNull(FtmsControl.TIMEOUT_MS) { awaitCancellation() }
            return false
        }
    }

    private class FakeLink(
        override val control: TreadmillControl,
    ) : TreadmillLink {
        override val name = "Treadmill"
        override val id = "treadmill"
        var reachable = true
        private var onData: ((MachineData) -> Unit)? = null
        private var dropped = CompletableDeferred<Unit>()

        fun send(data: MachineData) {
            onData?.invoke(data)
        }

        fun drop() {
            onData = null
            dropped.complete(Unit)
        }

        override suspend fun run(
            onConnected: () -> Unit,
            onData: (MachineData) -> Unit,
        ) {
            check(reachable) { "out of range" }
            dropped = CompletableDeferred()
            this.onData = onData
            onConnected()
            dropped.await()
        }
    }
}
