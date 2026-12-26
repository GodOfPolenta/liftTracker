// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.ftms.ControlPoint
import io.github.lifttracker.core.ftms.ControlPointResponse
import io.github.lifttracker.core.ftms.ControlPointResult
import io.github.lifttracker.core.ftms.InclinationRange
import io.github.lifttracker.core.ftms.MachineData
import io.github.lifttracker.core.ftms.MachineKind
import io.github.lifttracker.core.ftms.ResistanceRange
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.time.Instant
import java.time.ZoneOffset

private const val WORKOUT = "0190b3a0-0000-7000-8000-000000000001"
private const val SET = "0190b3a0-0000-7000-8000-000000000002"

/** Machines other than a treadmill (docs/cardio-machines.md). */
@OptIn(ExperimentalCoroutinesApi::class)
@Suppress("TooManyFunctions")
class CardioMachineTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val store by lazy { CardioStore(folder.root) }
    private val control = FakeControl()
    private val bike = FakeLink(MachineKind.BIKE, control)
    private val memory = TreadmillMemory(MemoryKeyValues())
    private val handoff = TreadmillHandoff(MemoryKeyValues())
    private val events = mutableListOf<String>()
    private var warnings = 0
    private var cadence = 0.0

    private fun TestScope.recording(link: TreadmillLink = bike): TreadmillRecording {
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
                memory = memory,
                handoff = handoff,
                outputs =
                    TreadmillOutputs(
                        belt =
                            object : BeltWarningSink {
                                override fun warn() {
                                    warnings++
                                }

                                override fun clear() = Unit
                            },
                        onEvent = { events += it },
                    ),
            )
        recording.sessionName = { "Name of ${it.wire}" }
        recording.connect(link)
        runCurrent()
        return recording
    }

    /** One notification a second with the cadence alone, then the tick of that second. */
    private fun TestScope.run(seconds: Int) {
        repeat(seconds) {
            bike.send(MachineData(cadencePerMin = cadence))
            advanceTimeBy(1_000)
            runCurrent()
        }
    }

    @Test
    fun `a bike starts and ends a session by itself from its cadence`() =
        runTest {
            val recording = recording()
            run(5)
            assertEquals(TreadmillPhase.CONNECTED, recording.state.value.phase)
            assertEquals(MachineKind.BIKE, recording.state.value.kind)
            assertFalse(recording.state.value.canStopBelt)
            cadence = 70.0
            run(4)
            assertEquals(TreadmillPhase.RECORDING, recording.state.value.phase)
            run(56)
            cadence = 0.0
            run(182)

            assertEquals(TreadmillPhase.CONNECTED, recording.state.value.phase)
            val finished = recording.state.value.finished!!
            assertEquals(MachineKind.BIKE, finished.kind)
            assertEquals("Name of bike", finished.name)
            assertEquals(59.0, finished.summary.durationS.toDouble(), 1.0)
            // The window in which the pedals stop averages both.
            assertEquals(68.8, finished.summary.avgCadencePerMin!!, 0.1)
            assertEquals(emptyList<String>(), events)
        }

    @Test
    fun `a ticked set and one press on a bike send no command, warning or event`() =
        runTest {
            val recording = recording()
            cadence = 70.0
            run(10)
            recording.endNow()
            run(20)
            cadence = 0.0
            run(2)
            recording.openForSet(SetRef(WORKOUT, SET))
            cadence = 70.0
            run(10)
            recording.setDone(SetRef(WORKOUT, SET))
            run(30)
            recording.stopBelt()
            recording.startBelt("Name")
            run(10)

            assertEquals(2, store.sessions().size)
            assertTrue(handoff.take().contains("\"set\":\"$SET\""))
            assertFalse(recording.state.value.stoppingBelt)
            assertEquals(0, control.beltCommands)
            assertEquals(emptyList<Double>(), control.levels)
            assertEquals(0, warnings)
            assertEquals(emptyList<String>(), events)
        }

    @Test
    fun `an accepted resistance, and the next one from what the machine reports`() =
        runTest {
            val recording = recording()
            recording.changeResistance(up = true)
            assertTrue(recording.state.value.resistance.busy)
            // One command at a time.
            recording.changeResistance(up = true)
            runCurrent()
            assertEquals(listOf(1.0), control.levels)
            assertFalse(recording.state.value.resistance.busy)
            recording.changeResistance(up = true)
            runCurrent()
            // The report may lag behind the command, for some seconds.
            bike.send(MachineData(resistanceLevel = 1.0))
            recording.changeResistance(up = true)
            runCurrent()
            assertEquals(listOf(1.0, 2.0, 3.0), control.levels)
            bike.send(MachineData(resistanceLevel = 7.0))
            advanceTimeBy(TreadmillRecording.SETTLE_MS + 1)
            recording.changeResistance(up = false)
            runCurrent()

            assertEquals(listOf(1.0, 2.0, 3.0, 6.0), control.levels)
            assertNull(recording.state.value.resistance.failure)
        }

    @Test
    fun `a resistance not supported is remembered and the control goes away`() =
        runTest {
            val recording = recording()
            control.answer = CommandResult.NOT_SUPPORTED
            recording.changeResistance(up = true)
            runCurrent()

            assertNull(recording.state.value.resistance.range)
            assertEquals(CommandResult.NOT_SUPPORTED, recording.state.value.resistance.failure)
            assertTrue(memory.refusesResistance("bike"))
            recording.disconnect()
            recording.connect(bike)
            runCurrent()
            assertNull(recording.state.value.resistance.range)
            assertNull(recording.state.value.resistance.failure)
        }

    @Test
    fun `without an answer the control stays and says so`() =
        runTest {
            val recording = recording()
            control.answer = CommandResult.NO_ANSWER
            recording.changeResistance(up = true)
            advanceTimeBy(FtmsControl.TIMEOUT_MS + 1)
            runCurrent()

            assertEquals(CommandResult.NO_ANSWER, recording.state.value.resistance.failure)
            assertEquals(control.resistanceRange, recording.state.value.resistance.range)
            assertFalse(memory.refusesResistance("bike"))
        }

    @Test
    fun `one machine of each kind is remembered, and the kind used last`() =
        runTest {
            assertEquals(MachineKind.TREADMILL, memory.lastKind)
            memory.treadmill = RememberedTreadmill("old", "Old")
            recording()

            assertEquals(MachineKind.BIKE, memory.lastKind)
            assertEquals(RememberedTreadmill("bike", "bike"), memory.machine(MachineKind.BIKE))
            assertEquals(RememberedTreadmill("old", "Old"), memory.treadmill)
            assertNull(memory.machine(MachineKind.ROWER))
        }

    @Test
    fun `a treadmill takes no resistance and keeps power out of its document`() =
        runTest {
            val treadmill = FakeLink(MachineKind.TREADMILL, control)
            val recording = recording(treadmill)
            assertNull(recording.state.value.resistance.range)
            recording.changeResistance(up = true)
            repeat(10) {
                treadmill.send(MachineData(speedMps = 2.0, powerOutputW = 100))
                advanceTimeBy(1_000)
                runCurrent()
            }
            recording.stop()
            recording.save()

            val json =
                store.json(
                    store
                        .sessions()
                        .single()
                        .header.id,
                )!!
            assertTrue(json.contains("\"kind\":\"treadmill\""))
            assertFalse(json.contains("power"))
            assertEquals(emptyList<Double>(), control.levels)
        }

    @Test
    fun `moving, still and unknown from the values of a machine`() {
        val feed = TreadmillFeed()
        assertNull(feed.motion(0))
        feed.add(0, MachineData(powerOutputW = 4))
        assertEquals(0.0, feed.motion(1_000))
        feed.add(2_000, MachineData(powerOutputW = 5))
        assertEquals(1.0, feed.motion(3_000))
        // A moving value that is no longer reported is unknown, a still one stays.
        assertNull(feed.motion(8_000))
        feed.add(9_000, MachineData(powerOutputW = 0, speedMps = 0.0))
        assertEquals(0.0, feed.motion(60_000))
    }

    @Test
    fun `control is requested with the first resistance, and answers are told apart`() =
        runTest {
            val responses = MutableSharedFlow<ControlPointResponse>(extraBufferCapacity = 4)
            val sent = mutableListOf<Int>()
            var result = ControlPointResult.SUCCESS
            val ftms =
                FtmsControl(null, responses, ResistanceRange(1.0, 16.0, 1.0)) { request ->
                    val op = request[0].toInt()
                    sent += op
                    val answer = if (op == ControlPoint.OP_REQUEST_CONTROL) ControlPointResult.SUCCESS else result
                    responses.emit(ControlPointResponse(op, answer))
                }
            assertEquals(emptyList<Int>(), sent)

            assertEquals(CommandResult.ACCEPTED, ftms.setResistance(3.0))
            result = ControlPointResult.NOT_SUPPORTED
            assertEquals(CommandResult.NOT_SUPPORTED, ftms.setResistance(3.0))
            result = ControlPointResult.INVALID_PARAMETER
            assertEquals(CommandResult.REFUSED, ftms.setResistance(3.0))
            assertEquals(listOf(0, 4, 4, 4), sent)
        }

    private class FakeControl : TreadmillControl {
        override val inclinationRange = InclinationRange(0.0, 15.0, 0.5)
        override val resistanceRange = ResistanceRange(1.0, 16.0, 1.0)
        var answer = CommandResult.ACCEPTED
        var beltCommands = 0
        val levels = mutableListOf<Double>()

        override suspend fun setIncline(percent: Double): Boolean {
            beltCommands++
            return true
        }

        override suspend fun stopBelt(): Boolean {
            beltCommands++
            return true
        }

        override suspend fun startBelt(): Boolean {
            beltCommands++
            return true
        }

        override suspend fun setResistance(level: Double): CommandResult {
            levels += level
            if (answer == CommandResult.NO_ANSWER) delay(FtmsControl.TIMEOUT_MS)
            return answer
        }
    }

    private class FakeLink(
        override val kind: MachineKind,
        override val control: TreadmillControl,
    ) : TreadmillLink {
        override val name = kind.wire
        override val id = kind.wire
        private var onData: ((MachineData) -> Unit)? = null

        fun send(data: MachineData) {
            onData?.invoke(data)
        }

        override suspend fun run(
            onConnected: () -> Unit,
            onData: (MachineData) -> Unit,
        ) {
            this.onData = onData
            onConnected()
            CompletableDeferred<Unit>().await()
        }
    }
}
