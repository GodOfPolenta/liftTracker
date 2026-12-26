// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.push

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

private const val G = 9.81

class PushMeterTest {
    /** At rest, or [stroke] metres down and up in [seconds]; [turn] tilts the wrist (rad). Returns the end. */
    private fun PushMeter.feed(
        seconds: Double,
        start: Double = 0.0,
        stroke: Double = 0.0,
        turn: Double = 0.0,
    ): Double {
        val n = (seconds * 50).roundToInt()
        val w = 2 * PI / seconds
        for (i in 0 until n) {
            val a = G - stroke / 2 * w * w * cos(w * i / 50)
            add(start + i / 50.0 + 0.01, a * cos(turn), a * sin(turn), 0.0)
        }
        return start + n / 50.0
    }

    private fun lift(
        strokes: List<Double>,
        cycles: List<Double>,
        reps: Int,
        setup: Double = 0.0,
    ): List<Push> {
        val meter = PushMeter()
        var end = meter.feed(8.0)
        if (setup != 0.0) end = meter.feed(2.5, end, setup, turn = 1.2)
        strokes.zip(cycles).forEach { (stroke, cycle) -> end = meter.feed(cycle, end, stroke) }
        meter.feed(8.0, end)
        return meter.pushes(reps)
    }

    private val strokes = List(5) { 0.4 }
    private val cycles = List(5) { 2.5 }

    @Test
    fun `a clean set`() {
        val found = lift(strokes, cycles, 5)
        assertEquals(5, found.size)
        // The way up is the second half of each cycle.
        found.forEachIndexed { i, push ->
            assertEquals(9.25 + 2.5 * i, push.startS, 0.25)
            assertEquals(0.4, push.strokeM, 0.08)
        }
    }

    @Test
    fun `slower reps have a lower speed`() {
        val speed = lift(strokes, listOf(2.0, 2.0, 2.4, 2.8, 3.2), 5).map { it.strokeM / it.durationS }
        assertTrue(speed[4] < 0.75 * speed[1])
    }

    @Test
    fun `a setup with the wrist turned is not a rep`() {
        val found = lift(strokes, cycles, 5, setup = 0.4)
        assertEquals(5, found.size)
        assertTrue(found[0].startS > 10.5)
    }

    @Test
    fun `a last push cut short is still one`() {
        val found = lift(List(7) { 0.4 } + 0.16, List(7) { 2.5 } + 1.6, 8)
        assertEquals(8, found.size)
        assertTrue(found[7].strokeM < 0.6 * found[3].strokeM)
    }

    @Test
    fun `nothing when it is not clear`() {
        assertEquals(emptyList<Push>(), lift(strokes, cycles, 2))
        assertEquals(emptyList<Push>(), lift(strokes, cycles, 6))
        assertEquals(emptyList<Push>(), lift(List(5) { 0.05 }, cycles, 5))
        assertEquals(emptyList<Push>(), PushMeter().pushes(5))
    }

    @Test
    fun `a long gap or clear starts again`() {
        val meter = PushMeter()
        var end = 0.0
        repeat(5) { end = meter.feed(2.5, end, 0.4) }
        meter.feed(5.0, end + 1)
        assertEquals(emptyList<Push>(), meter.pushes(5))
        end += 10
        repeat(5) { end = meter.feed(2.5, end, 0.4) }
        meter.feed(5.0, end)
        assertEquals(5, meter.pushes(5).size)
        meter.clear()
        assertEquals(emptyList<Push>(), meter.pushes(5))
    }

    @Test
    fun `only the last three minutes are kept`() {
        val meter = PushMeter()
        var end = meter.feed(200.0)
        repeat(5) { end = meter.feed(2.5, end, 0.4) }
        meter.feed(8.0, end)
        val found = meter.pushes(5)
        assertEquals(5, found.size)
        assertEquals(201.25, found[0].startS, 0.25)
    }

    @Test
    fun `recorded clips give what the reference finds`() {
        val folder = File("../../tools/samples/push-speed")

        fun json(name: String) = Json.parseToJsonElement(File(folder, name).readText()).jsonObject

        val labels = json("labels.json")
        val expected = json("expected.json")
        assertEquals(expected.keys, labels.keys)
        for ((name, label) in labels) {
            val meter = PushMeter()
            File(folder, "$name.csv").readLines().drop(1).forEach { line ->
                val values = line.split(',').map(String::toDouble)
                meter.add(values[0], values[1], values[2], values[3])
            }
            val found =
                meter.pushes(
                    label.jsonObject
                        .getValue("reps")
                        .jsonPrimitive.int,
                )
            val pushes = expected.getValue(name).jsonArray
            assertEquals(pushes.size, found.size, name)
            pushes.zip(found).forEach { (want, push) ->
                assertArrayEquals(
                    want.jsonArray.map { it.jsonPrimitive.double }.toDoubleArray(),
                    doubleArrayOf(push.startS, push.durationS, push.strokeM),
                    1e-6,
                    name,
                )
            }
        }
    }
}
