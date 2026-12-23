// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.HeartRange
import io.github.lifttracker.core.cardio.InclineOff
import io.github.lifttracker.core.cardio.SilenceWarning
import io.github.lifttracker.core.ftms.InclinationRange
import io.github.lifttracker.core.ftms.TreadmillData
import io.github.lifttracker.core.heartrate.HeartSource
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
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

@OptIn(ExperimentalCoroutinesApi::class)
@Suppress("TooManyFunctions")
class TreadmillAutoTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val store by lazy { CardioStore(folder.root) }
    private val control = FakeControl()
    private val link = FakeLink(control)
    private val strap = FakeStrap()
    private val values = MemoryKeyValues()
    private val handoff = TreadmillHandoff(values)
    private var watch: Int? = null

    private var speed = 0.0
    private var metres = 0
    private var machineHeart: Int? = null

    /** The warnings given, and null for each time one was taken back. */
    private val warnings = mutableListOf<SilenceWarning?>()

    private fun TestScope.connected(): TreadmillRecording {
        val recording =
            TreadmillRecording(
                scope = backgroundScope,
                store = store,
                clock =
                    TreadmillClock(
                        elapsedMs = { currentTime },
                        now = { Instant.parse("2026-12-22T10:00:00Z").plusMillis(currentTime) },
                        zone = { ZoneOffset.UTC },
                    ),
                onRecordingStarted = {},
                sources = HeartSources(watch = { watch }, strap = strap),
                handoff = handoff,
                warnings =
                    object : HeartWarningSink {
                        override fun warn(warning: SilenceWarning) {
                            warnings += warning
                        }

                        override fun clear() {
                            warnings += null
                        }
                    },
            )
        recording.sessionName = "Treadmill"
        recording.connect(link)
        runCurrent()
        return recording
    }

    /** One notification a second, then the tick of that second. */
    private fun TestScope.run(seconds: Int) {
        repeat(seconds) {
            metres += speed.toInt()
            link.send(
                TreadmillData(
                    speedMps = speed,
                    totalDistanceM = metres,
                    inclinationPercent = control.incline,
                    heartRateBpm = machineHeart,
                ),
            )
            advanceTimeBy(1_000)
            runCurrent()
        }
    }

    @Test
    fun `the belt starts and ends the session by itself`() =
        runTest {
            val recording = connected()
            speed = 2.0
            run(3)
            assertEquals(TreadmillPhase.CONNECTED, recording.state.value.phase)
            run(1)
            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            run(56)
            speed = 0.0
            run(180)
            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            run(2)

            assertEquals(TreadmillPhase.CONNECTED, recording.state.value.phase)
            val summary =
                recording.state.value.finished!!
                    .summary
            // Ends at the last movement, and begins with the movement that started it.
            assertEquals(59.0, summary.durationS.toDouble(), 1.0)
            assertEquals(118.0, summary.distanceM!!, 4.0)
        }

    @Test
    fun `after a discard the belt has to be still before the next one`() =
        runTest {
            val recording = connected()
            speed = 2.0
            run(10)
            recording.stop()
            recording.discard()
            run(20)
            assertEquals(TreadmillPhase.CONNECTED, recording.state.value.phase)
            speed = 0.0
            run(2)
            speed = 2.0
            run(5)
            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
        }

    @Test
    fun `the watch comes before the strap and the strap before the machine`() =
        runTest {
            val recording = connected()
            speed = 2.0
            machineHeart = 90
            run(10)
            assertEquals(HeartSource.MACHINE, recording.state.value.live.heartSource)
            assertTrue(strap.wanted)
            strap.value = 100
            run(5)
            assertEquals(HeartSource.STRAP, recording.state.value.live.heartSource)
            watch = 120
            run(60)
            assertEquals(120, recording.state.value.live.heartRateBpm)
            assertFalse(strap.wanted)
            recording.stop()

            recording.save()
            val json =
                store.json(
                    store
                        .sessions()
                        .single()
                        .header.id,
                )!!
            assertTrue(json.contains("\"hr_source\":\"watch\""))
            assertFalse(json.contains("hr_target"))
        }

    @Test
    fun `holding is off until turned on and only during a session`() =
        runTest {
            val recording = connected()
            watch = 170
            control.incline = 8.0
            recording.setHolding(true)
            run(2)
            assertFalse(recording.state.value.control.on)
            speed = 2.0
            run(60)
            assertEquals(emptyList<Double>(), control.commands)

            recording.setRange(HeartRange(120, 140, 10.0))
            recording.setHolding(true)
            run(21)
            assertEquals(listOf(6.0, 4.0), control.commands)

            recording.stop()
            assertEquals(InclineOff.SESSION_ENDED, recording.state.value.control.offReason)
            run(60)
            assertEquals(2, control.commands.size)
            recording.save()
            val json =
                store.json(
                    store
                        .sessions()
                        .single()
                        .header.id,
                )!!
            assertTrue(json.contains("\"hr_target\":{\"low_bpm\":120"))
        }

    @Test
    fun `a refused command and a lost link turn holding off`() =
        runTest {
            val recording = connected()
            watch = 170
            control.incline = 8.0
            speed = 2.0
            run(10)
            control.accepts = false
            recording.setHolding(true)
            run(2)
            assertEquals(InclineOff.COMMAND_FAILED, recording.state.value.control.offReason)

            control.accepts = true
            recording.setHolding(true)
            run(2)
            val sent = control.commands.size
            link.drop()
            runCurrent()
            assertEquals(InclineOff.LINK_LOST, recording.state.value.control.offReason)
            advanceTimeBy(TreadmillRecording.RETRY_MS + 1)
            run(60)
            assertEquals(sent, control.commands.size)
            assertEquals(0, control.stops)
        }

    @Test
    fun `a silence is warned once and the warning goes with the readings`() =
        runTest {
            val recording = connected()
            watch = 130
            speed = 2.0
            run(10)
            recording.setHolding(true)
            run(5)
            watch = null
            run(100)
            assertEquals(listOf<SilenceWarning?>(SilenceWarning.INCLINE_STAYS), warnings)
            assertEquals(emptyList<Double>(), control.commands)
            watch = 130
            run(29)
            assertEquals(1, warnings.size)
            run(3)
            assertEquals(listOf(SilenceWarning.INCLINE_STAYS, null), warnings)

            watch = null
            run(40)
            recording.setHolding(false)
            assertEquals(listOf(SilenceWarning.INCLINE_STAYS, null, SilenceWarning.INCLINE_STAYS, null), warnings)

            // And it goes with the session.
            warnings.clear()
            recording.setHolding(true)
            run(40)
            recording.stop()
            assertEquals(listOf(SilenceWarning.INCLINE_STAYS, null), warnings)
        }

    @Test
    fun `stopping the belt sends only the stop and turns holding off`() =
        runTest {
            val recording = connected()
            watch = 130
            speed = 2.0
            run(10)
            recording.setHolding(true)
            recording.stopBelt()
            runCurrent()

            assertEquals(1, control.stops)
            assertFalse(recording.state.value.control.on)
            assertEquals(emptyList<Double>(), control.commands)
            control.accepts = false
            recording.stopBelt()
            runCurrent()
            assertEquals(TreadmillNotice.STOP_FAILED, recording.state.value.notice)
        }

    @Test
    fun `saving a session opened for a set gives its result once`() =
        runTest {
            val recording = connected()
            recording.openForSet(SetRef(WORKOUT, SET))
            speed = 2.0
            run(20)
            recording.stop()

            assertTrue(recording.save())
            val result = TreadmillHandoff(values).take()
            assertTrue(result.contains("\"set\":\"$SET\""))
            assertTrue(result.contains("\"duration_s\":"))
            assertEquals("", handoff.take())
        }

    @Test
    fun `a session stopped after the screen was left drops the link`() =
        runTest {
            val recording = connected()
            speed = 2.0
            run(10)
            recording.disconnect()
            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            recording.stop()

            assertEquals(TreadmillPhase.IDLE, recording.state.value.phase)
            assertNotNull(recording.state.value.finished)
            assertNull(recording.state.value.control.machine)
        }

    private class FakeControl : TreadmillControl {
        override val inclinationRange = InclinationRange(0.0, 15.0, 0.5)
        var incline = 0.0
        var accepts = true
        var stops = 0
        val commands = mutableListOf<Double>()

        override suspend fun setIncline(percent: Double): Boolean {
            commands += percent
            if (accepts) incline = percent
            return accepts
        }

        override suspend fun stopBelt(): Boolean {
            stops++
            return accepts
        }
    }

    private class FakeStrap : StrapMonitor {
        var value: Int? = null
        var wanted = false

        override fun bpm(): Int? = value.takeIf { wanted }

        override fun setWanted(
            wanted: Boolean,
            treadmillId: String?,
        ) {
            this.wanted = wanted
        }
    }

    private class FakeLink(
        override val control: TreadmillControl,
    ) : TreadmillLink {
        override val name = "Treadmill"
        override val id = "treadmill"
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
            dropped = CompletableDeferred()
            this.onData = onData
            onConnected()
            dropped.await()
        }
    }
}
