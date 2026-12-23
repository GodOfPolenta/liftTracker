// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.cardio

import io.github.lifttracker.core.ftms.InclinationRange
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.exp
import kotlin.math.sign

/** A treadmill and a runner: the commands are accepted at once and the incline follows. */
private class Rig(
    machine: InclinationRange = InclinationRange(0.0, 15.0, 0.5),
    range: HeartRange = HeartRange(120, 140, 10.0),
    var incline: Double? = 0.0,
) {
    val control = InclineControl(machine, range)
    var second = 0
    var bpm: Int? = 130
    var speed: Double? = 2.0
    var follows = true
    var accepts = true

    /** Second and kind of every warning. */
    val warnings = mutableListOf<Pair<Int, SilenceWarning>>()

    /** Second and value of every command. */
    val commands = mutableListOf<Pair<Int, Double>>()

    init {
        control.turnOn(0)
    }

    /** Runs up to and including [until]. */
    fun run(until: Int) {
        while (second <= until) {
            control.tick(InclineInput(second * 1000L, bpm, speed, incline))?.let {
                commands += second to it
                control.commandResult(accepts)
                if (accepts && follows) incline = it
            }
            control.takeWarning()?.let { warnings += second to it }
            second++
        }
    }
}

@Suppress("TooManyFunctions")
class InclineControlTest {
    @Test
    fun `in the range nothing happens`() {
        val rig = Rig()
        rig.run(600)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
        assertEquals(InclineStatus.HOLDING, rig.control.status)
    }

    @Test
    fun `off it asks for nothing`() {
        val rig = Rig(incline = 14.0)
        rig.control.turnOff()
        rig.bpm = 190
        rig.run(100)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
        assertEquals(InclineStatus.OFF, rig.control.status)
        assertNull(rig.control.offReason)
    }

    @Test
    fun `above the highest allowed it goes to the highest allowed at once`() {
        val rig = Rig(incline = 14.0)
        rig.run(10)
        assertEquals(listOf(0 to 10.0), rig.commands)
    }

    @Test
    fun `the machine maximum caps the highest allowed`() {
        val rig = Rig(InclinationRange(0.0, 8.0, 1.0), incline = 9.0)
        rig.run(0)
        assertEquals(listOf(0 to 8.0), rig.commands)
    }

    @Test
    fun `far above the range it goes down 2 steps every 20 seconds`() {
        val rig = Rig(incline = 8.0)
        rig.bpm = 151
        rig.run(40)
        assertEquals(listOf(0 to 6.0, 20 to 4.0, 40 to 2.0), rig.commands)
    }

    @Test
    fun `above the range it goes down 1 step every 30 seconds`() {
        val rig = Rig(incline = 8.0)
        rig.bpm = 150
        rig.run(60)
        assertEquals(listOf(0 to 7.0, 30 to 6.0, 60 to 5.0), rig.commands)
    }

    @Test
    fun `above the range but already falling it waits`() {
        val rig = Rig(incline = 8.0)
        for (second in 0..60) {
            rig.bpm = 200 - second
            rig.run(second)
        }
        // The first one without a trend yet, then nothing while the fall is seen.
        assertEquals(listOf(0 to 6.0, 20 to 4.0, 40 to 2.0), rig.commands)
    }

    @Test
    fun `below the range it goes up 1 step, 60 seconds after turning on`() {
        val rig = Rig()
        rig.bpm = 100
        rig.run(59)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
        rig.run(180)
        assertEquals(listOf(60 to 1.0, 120 to 2.0, 180 to 3.0), rig.commands)
    }

    @Test
    fun `below the range but already rising it waits`() {
        val rig = Rig()
        for (second in 0..100) {
            rig.bpm = 60 + second / 2
            rig.run(second)
        }
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
    }

    @Test
    fun `it does not raise without 30 seconds of history`() {
        val rig = Rig()
        rig.bpm = null
        rig.run(100)
        rig.bpm = 100
        rig.run(130)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
    }

    @Test
    fun `without heart rate it holds and the times start again`() {
        val rig = Rig()
        rig.bpm = 100
        rig.run(50)
        rig.bpm = null
        rig.run(200)
        assertEquals(InclineStatus.WAITING_HEART_RATE, rig.control.status)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
        rig.bpm = 100
        rig.run(260)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
        rig.run(261)
        assertEquals(listOf(261 to 1.0), rig.commands)
        assertTrue(rig.control.isOn)
    }

    @Test
    fun `with the belt still or unknown it holds`() {
        for (speed in listOf(0.0, null)) {
            val rig = Rig(incline = 14.0)
            rig.speed = speed
            rig.bpm = 190
            rig.run(100)
            assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
            assertEquals(InclineStatus.BELT_STILL, rig.control.status)
            rig.speed = 1.0
            rig.run(101)
            // Above the highest allowed has no waiting time.
            assertEquals(listOf(101 to 10.0), rig.commands)
        }
    }

    @Test
    fun `without a reported incline it asks for nothing`() {
        val rig = Rig(incline = null)
        rig.bpm = 190
        rig.run(100)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
        assertEquals(InclineStatus.WAITING_INCLINE, rig.control.status)
    }

    @Test
    fun `it never goes below zero or the machine minimum`() {
        val rig = Rig(InclinationRange(-3.0, 15.0, 1.0), incline = 1.0)
        rig.bpm = 190
        rig.run(200)
        assertEquals(listOf(0 to 0.0), rig.commands)

        val high = Rig(InclinationRange(2.0, 15.0, 1.0), incline = 3.0)
        high.bpm = 190
        high.run(200)
        assertEquals(listOf(0 to 2.0), high.commands)
    }

    @Test
    fun `lowering from a decline never raises`() {
        val rig = Rig(InclinationRange(-3.0, 15.0, 1.0), incline = -2.0)
        rig.bpm = 190
        rig.run(200)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
    }

    @Test
    fun `a step is 1 percent rounded to the increment, at least one increment`() {
        val cases = mapOf(0.5 to 7.0, 0.3 to 7.2, 2.0 to 6.0, 0.1 to 7.0)
        for ((increment, expected) in cases) {
            val rig = Rig(InclinationRange(0.0, 15.0, increment), incline = 8.0)
            rig.bpm = 145
            rig.run(0)
            assertEquals(listOf(0 to expected), rig.commands, "increment $increment")
        }
    }

    @Test
    fun `the highest allowed is rounded down to the increment`() {
        val rig = Rig(InclinationRange(0.0, 15.0, 2.0), HeartRange(120, 140, 5.0), incline = 8.0)
        rig.run(0)
        assertEquals(listOf(0 to 4.0), rig.commands)
    }

    @Test
    fun `a change on the console before any command turns it off`() {
        val rig = Rig(incline = 5.0)
        rig.run(10)
        rig.incline = 6.0
        rig.run(40)
        // Still moving when it was turned on: where it settled counts.
        assertTrue(rig.control.isOn)
        rig.incline = 12.0
        rig.run(41)
        assertEquals(InclineOff.MANUAL_CHANGE, rig.control.offReason)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
    }

    @Test
    fun `a change on the console turns it off 20 seconds after the command`() {
        val rig = Rig(incline = 8.0)
        rig.bpm = 145
        rig.run(0)
        rig.bpm = 130
        rig.run(5)
        rig.incline = 12.0
        rig.run(19)
        assertTrue(rig.control.isOn)
        rig.run(100)
        assertFalse(rig.control.isOn)
        assertEquals(InclineOff.MANUAL_CHANGE, rig.control.offReason)
        assertEquals(1, rig.commands.size)
    }

    @Test
    fun `lowering the highest allowed applies at once`() {
        val rig = Rig(incline = 8.0)
        rig.bpm = 145
        rig.run(0)
        rig.bpm = 130
        rig.control.range = HeartRange(maxInclinePercent = 5.0)
        rig.run(1)
        assertEquals(listOf(0 to 7.0, 1 to 5.0), rig.commands)
    }

    @Test
    fun `a difference within half a percent is no change`() {
        val rig = Rig(incline = 8.0)
        rig.bpm = 145
        rig.run(0)
        rig.bpm = 130
        rig.incline = 7.5
        rig.run(100)
        assertTrue(rig.control.isOn)
    }

    @Test
    fun `with a coarse machine the tolerance is half a step`() {
        val rig = Rig(InclinationRange(0.0, 15.0, 2.0), incline = 8.0)
        rig.bpm = 145
        rig.run(0)
        rig.bpm = 130
        rig.incline = 7.0
        rig.run(100)
        assertTrue(rig.control.isOn)
    }

    @Test
    fun `a slow motor that arrives within 20 seconds is no change`() {
        val rig = Rig(incline = 8.0)
        rig.follows = false
        rig.bpm = 151
        rig.run(0)
        rig.bpm = 130
        for (second in 1..19) {
            rig.incline = if (second < 19) 8.0 - second * 0.1 else 6.0
            rig.run(second)
        }
        rig.run(100)
        assertTrue(rig.control.isOn)
    }

    @Test
    fun `a refused command turns it off`() {
        val control = InclineControl(InclinationRange(0.0, 15.0, 0.5), HeartRange(120, 140, 10.0))
        control.turnOn(0)
        assertEquals(7.0, control.tick(InclineInput(0, 145, 2.0, 8.0)))
        assertNull(control.tick(InclineInput(40_000, 145, 2.0, 7.0)), "nothing while unanswered")
        control.commandResult(false)
        assertEquals(InclineOff.COMMAND_FAILED, control.offReason)
        assertNull(control.tick(InclineInput(80_000, 145, 2.0, 7.0)))
    }

    @Test
    fun `status says what it is doing`() {
        val rig = Rig(incline = 8.0)
        rig.follows = false
        rig.bpm = 145
        rig.run(1)
        assertEquals(InclineStatus.LOWERING, rig.control.status)
        rig.incline = 7.0
        rig.run(2)
        assertEquals(InclineStatus.HOLDING, rig.control.status)
    }

    /** Raised three times from [from], to `from + 3` at second 180, then silent from second 201. */
    private fun raised(from: Double = 0.0): Rig {
        val rig = Rig(incline = from)
        rig.bpm = 100
        rig.run(200)
        rig.bpm = null
        rig.commands.clear()
        return rig
    }

    @Test
    fun `a silence warns once at 30 s and steps down every 60 s to the starting incline`() {
        val rig = raised(from = 2.0)
        rig.run(230)
        assertEquals(emptyList<Pair<Int, SilenceWarning>>(), rig.warnings)
        rig.run(260)
        assertEquals(listOf(231 to SilenceWarning.WILL_LOWER), rig.warnings)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
        rig.run(261)
        assertEquals(InclineStatus.LOWERING, rig.control.status)
        rig.run(900)
        assertEquals(listOf(261 to 4.0, 321 to 3.0, 381 to 2.0), rig.commands)
        assertEquals(1, rig.warnings.size)
        assertEquals(InclineStatus.WAITING_HEART_RATE, rig.control.status)
        assertTrue(rig.control.silenceWarned)
    }

    @Test
    fun `without any reading since turning on the count starts there`() {
        val rig = Rig(incline = 5.0)
        rig.bpm = null
        rig.run(600)
        assertEquals(listOf(30 to SilenceWarning.INCLINE_STAYS), rig.warnings)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
    }

    @Test
    fun `a silence sends nothing when the control has only lowered`() {
        val rig = Rig(incline = 8.0)
        rig.bpm = 145
        rig.run(0)
        rig.bpm = null
        rig.run(600)
        assertEquals(listOf(0 to 7.0), rig.commands)
        assertEquals(listOf(31 to SilenceWarning.INCLINE_STAYS), rig.warnings)
    }

    @Test
    fun `a silence never goes above the allowed maximum`() {
        val rig = raised()
        rig.control.range = HeartRange(120, 140, 1.0)
        rig.run(600)
        assertEquals(listOf(261 to 1.0, 321 to 0.0), rig.commands)

        val above = Rig(incline = 14.0)
        above.run(0)
        above.bpm = null
        above.run(600)
        assertEquals(listOf(0 to 10.0), above.commands)
    }

    @Test
    fun `a lone reading does not restart the count`() {
        val rig = raised()
        rig.run(240)
        rig.bpm = 130
        rig.run(241)
        rig.bpm = null
        rig.run(261)
        assertEquals(listOf(261 to 2.0), rig.commands)
        assertEquals(1, rig.warnings.size)
    }

    @Test
    fun `30 s of readings end the silence and arm the warning again`() {
        val rig = raised()
        rig.run(240)
        rig.bpm = 130
        rig.run(270)
        assertTrue(rig.control.silenceWarned)
        rig.run(271)
        assertFalse(rig.control.silenceWarned)
        rig.bpm = null
        rig.run(332)
        assertEquals(listOf(231 to SilenceWarning.WILL_LOWER, 302 to SilenceWarning.WILL_LOWER), rig.warnings)
        assertEquals(listOf(332 to 2.0), rig.commands)
    }

    @Test
    fun `a still belt restarts the count and does not warn again`() {
        val rig = raised()
        rig.run(240)
        rig.speed = 0.0
        rig.run(500)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
        rig.speed = 2.0
        rig.run(560)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
        rig.run(561)
        assertEquals(listOf(561 to 2.0), rig.commands)
        assertEquals(1, rig.warnings.size)
    }

    @Test
    fun `a silence without a reported incline warns and sends nothing`() {
        val rig = raised()
        rig.incline = null
        rig.run(600)
        assertEquals(1, rig.warnings.size)
        assertEquals(emptyList<Pair<Int, Double>>(), rig.commands)
    }

    @Test
    fun `a console change during a silence turns it off`() {
        val rig = raised()
        rig.run(270)
        rig.incline = 6.0
        rig.run(600)
        assertEquals(InclineOff.MANUAL_CHANGE, rig.control.offReason)
        assertEquals(listOf(261 to 2.0), rig.commands)
    }

    @Test
    fun `a command refused during a silence turns it off`() {
        val rig = raised()
        rig.accepts = false
        rig.run(600)
        assertEquals(InclineOff.COMMAND_FAILED, rig.control.offReason)
        assertEquals(listOf(261 to 2.0), rig.commands)
        assertFalse(rig.control.silenceWarned)
    }

    @Test
    fun `an unanswered step down blocks the next one`() {
        val control = InclineControl(InclinationRange(0.0, 15.0, 0.5), HeartRange(120, 140, 10.0))
        control.turnOn(0)
        assertEquals(10.0, control.tick(InclineInput(0, 130, 2.0, 12.0)))
        control.commandResult(true)
        control.range = HeartRange(120, 140, 8.0)
        assertEquals(8.0, control.tick(InclineInput(1_000, 130, 2.0, 10.0)))
        assertNull(control.tick(InclineInput(100_000, null, 2.0, 8.0)))
        assertNull(control.tick(InclineInput(200_000, null, 2.0, 8.0)))
    }

    @Test
    fun `a runner whose heart follows the incline with a lag settles in the range`() {
        for ((rest, perPercent) in listOf(105 to 4.0, 100 to 6.0, 150 to -0.0, 128 to 3.0, 60 to 2.0)) {
            val max = 10.0
            val rig = Rig(range = HeartRange(120, 140, max), incline = if (rest >= 140) 8.0 else 0.0)
            var heart = rest + perPercent * rig.incline!!
            val smoothing = 1 - exp(-1.0 / 60)
            for (second in 0..3600) {
                heart += (rest + perPercent * rig.incline!! - heart) * smoothing
                rig.bpm = heart.toInt()
                rig.run(second)
            }
            val values = rig.commands.map { it.second }
            assertTrue(values.all { it in 0.0..max }, "$rest: $values")
            val directions = values.zipWithNext { a, b -> sign(b - a) }
            val reversals = directions.zipWithNext().count { (a, b) -> a != b }
            assertTrue(reversals <= 3, "$rest: $reversals reversals in $values")
            assertTrue(rig.control.isOn)
            // Settled: nothing changed in the last 20 minutes.
            assertTrue(rig.commands.none { it.first > 2400 }, "$rest: ${rig.commands}")
            val reachable = rest + perPercent * max >= 120 && rest <= 140
            if (reachable) assertTrue(heart in 118.0..142.0, "$rest: ended at $heart")
        }
    }
}
