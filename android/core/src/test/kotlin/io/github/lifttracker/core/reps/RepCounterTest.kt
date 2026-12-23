// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.reps

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import java.io.File
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

/** Gradle runs the tests in `android/core`. */
private val FOLDER = File("../../tools/samples/rep-counting")
private const val TIME_TOLERANCE_S = 1e-6
private const val SCORE_TOLERANCE = 1e-6

class RepCounterTest {
    /** At rest, or the forearm turning by about 70 degrees and back [reps] times. Returns the end. */
    private fun feed(
        counter: RepCounter,
        seconds: Double,
        start: Double = 0.0,
        reps: Int = 0,
        cycleS: Double = 2.5,
    ): Double {
        val n = ((if (reps > 0) reps * cycleS else seconds) * 50).roundToInt()
        for (i in 0 until n) {
            val t = i / 50.0
            var angle = 0.0
            var speed = 0.0
            if (reps > 0) {
                val w = 2 * PI / cycleS
                angle = 0.6 * (1 - cos(w * t))
                speed = 0.6 * w * sin(w * t)
            }
            counter.add(start + t + 0.01, doubleArrayOf(9.8 * cos(angle), 9.8 * sin(angle), 0.0, 0.0, 0.0, speed))
        }
        return start + n / 50.0
    }

    private fun counted(
        reps: Int,
        cycleS: Double = 2.5,
    ): RepCount? {
        val counter = RepCounter()
        val end = feed(counter, 0.0, feed(counter, 5.0), reps, cycleS)
        feed(counter, 4.0, end)
        return counter.count()
    }

    @ParameterizedTest
    @CsvSource(
        "4,1.2",
        "5,1.2",
        "8,1.2",
        "12,1.2",
        "20,1.2",
        "4,2.5",
        "5,2.5",
        "8,2.5",
        "12,2.5",
        "20,2.5",
        "4,5.0",
        "5,5.0",
        "8,5.0",
        "12,5.0",
        "20,5.0",
    )
    fun `counts a clean set`(
        reps: Int,
        cycleS: Double,
    ) {
        val found = counted(reps, cycleS)!!
        assertEquals(reps, found.reps)
        assertEquals(5.0, found.startS, 0.2 * cycleS)
        assertEquals(5 + reps * cycleS, found.endS, 0.2 * cycleS)
    }

    @Test
    fun `nothing at rest or for one rep`() {
        assertNull(counted(1))
        val counter = RepCounter()
        assertNull(counter.count())
        feed(counter, 30.0)
        assertNull(counter.count())
    }

    @Test
    fun `an old set is forgotten`() {
        val counter = RepCounter()
        feed(counter, 35.0, feed(counter, 0.0, reps = 8))
        assertNull(counter.count())
    }

    @Test
    fun `a long gap or clear starts again`() {
        val counter = RepCounter()
        var end = feed(counter, 0.0, reps = 8)
        feed(counter, 3.0, end + 1)
        assertNull(counter.count())
        end = feed(counter, 0.0, end + 10, reps = 8)
        assertNotNull(counter.count())
        counter.clear()
        assertNull(counter.count())
    }

    @Test
    fun `recorded clips give what the reference gives`() {
        val expected = json("expected.json")
        val clips = clips()
        assertEquals(expected.keys, clips.map { it.nameWithoutExtension }.toSet())
        for (clip in clips) {
            val name = clip.nameWithoutExtension
            val got = countClip(clip)
            val want = expected.getValue(name)
            if (want is JsonNull) {
                assertNull(got, name)
                continue
            }
            val values = want.jsonObject

            fun number(key: String) = values.getValue(key).jsonPrimitive.double
            assertNotNull(got, name)
            assertEquals(values.getValue("reps").jsonPrimitive.int, got!!.reps, name)
            assertEquals(number("start_s"), got.startS, TIME_TOLERANCE_S, name)
            assertEquals(number("end_s"), got.endS, TIME_TOLERANCE_S, name)
            val score = number("score")
            assertTrue(abs(got.score - score) <= SCORE_TOLERANCE * abs(score)) { "$name: ${got.score} != $score" }
        }
    }

    @Test
    fun `short sets of a learned movement give what the reference gives`() {
        for ((name, value) in json("short.json")) {
            val want = value.jsonObject

            fun number(key: String) = want.getValue(key).jsonPrimitive.double
            val clip = File(FOLDER, "$name.csv")
            val shape = countClip(clip)!!.shape!!
            val got = countClip(clip, number("until_s"), listOf(shape))!!
            assertTrue(got.known, name)
            assertEquals(want.getValue("reps").jsonPrimitive.int, got.reps, name)
            assertEquals(number("start_s"), got.startS, TIME_TOLERANCE_S, name)
            assertEquals(number("end_s"), got.endS, TIME_TOLERANCE_S, name)
            assertEquals(number("score"), got.score, SCORE_TOLERANCE * number("score"), name)
        }
    }

    @Test
    fun `a learned movement is not found at rest`() {
        val shape = countClip(File(FOLDER, "bench-press.csv"))!!.shape!!
        assertNull(countClip(File(FOLDER, "rest.csv"), shapes = listOf(shape)))
        val counter = RepCounter()
        feed(counter, 30.0)
        assertNull(counter.count(listOf(shape)))
    }

    @Test
    fun `recorded clips match their labels`() {
        val labels = json("labels.json")
        for (clip in clips()) {
            val label = labels.getValue(clip.nameWithoutExtension).jsonObject
            assertEquals(label.getValue("reps").jsonPrimitive.int, countClip(clip)?.reps ?: 0, clip.name)
        }
    }
}

private fun clips(): List<File> {
    val clips = FOLDER.listFiles { f -> f.extension == "csv" }?.sorted().orEmpty()
    assertTrue(clips.isNotEmpty()) { "No rep-counting clips in ${FOLDER.absolutePath}" }
    return clips
}

private fun json(name: String): JsonObject {
    val file = File(FOLDER, name)
    assertTrue(file.isFile) { "Missing ${file.absolutePath}" }
    return Json.parseToJsonElement(file.readText()).jsonObject
}

private fun countClip(
    clip: File,
    untilS: Double = Double.POSITIVE_INFINITY,
    shapes: List<RepShape> = emptyList(),
): RepCount? {
    val counter = RepCounter()
    clip.readLines().drop(1).forEach { line ->
        val values = line.split(',').map { it.toDouble() }
        if (values[0] < untilS) counter.add(values[0], DoubleArray(values.size - 1) { values[it + 1] })
    }
    return counter.count(shapes)
}
