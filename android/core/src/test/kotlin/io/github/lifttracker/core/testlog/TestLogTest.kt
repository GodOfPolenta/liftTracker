// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.testlog

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File
import java.nio.file.Files

class TestLogTest {
    private val folder = Files.createTempDirectory("test-log").toFile()
    private val clock = TestClock(nanos = { 7L }, millis = { 9L }, stamp = { "20260102-030405" })

    @AfterEach
    fun clean() {
        folder.deleteRecursively()
    }

    @Test
    fun `an event is a line of JSON with ns, ms and type`() {
        val lines = mutableListOf<String>()
        val log = TestLog(folder, clock, { lines.add(it) })
        log.event("message") { put("json", "a \"b\"\nc") }
        log.flush()
        val written = File(folder, "events-20260102-030405.jsonl").readLines()
        assertEquals(lines, written)
        val line = Json.parseToJsonElement(written.single()).jsonObject
        assertEquals("7", line.getValue("ns").jsonPrimitive.content)
        assertEquals("9", line.getValue("ms").jsonPrimitive.content)
        assertEquals("message", line.getValue("type").jsonPrimitive.content)
        assertEquals("a \"b\"\nc", line.getValue("json").jsonPrimitive.content)
        log.close()
    }

    @Test
    fun `motion rows follow the header and the values are copied`() {
        val log = TestLog(folder, clock)
        val values = doubleArrayOf(0.1f.toDouble(), 1.0, 9.8f.toDouble(), 0.0, -0.5, 2.0)
        log.motion(2L, 1L, values)
        values.fill(0.0)
        log.flush()
        assertEquals(
            listOf("ns,gyro_ns,ax,ay,az,gx,gy,gz", "2,1,0.1,1.0,9.8,0.0,-0.5,2.0"),
            File(folder, "motion-20260102-030405.csv").readLines(),
        )
        log.close()
    }

    @Test
    fun `only the newest files are kept`() {
        repeat(TestLog.MAX_FILES + 5) { File(folder, "motion-20250101-0000%02d.csv".format(it)).writeText("x") }
        val log = TestLog(folder, clock)
        log.event("start")
        log.flush()
        val names = TestLog.files(folder).map { it.name }
        assertEquals(TestLog.MAX_FILES, names.size)
        assertEquals("events-20260102-030405.jsonl", names.first())
        assertTrue("motion-20250101-000000.csv" !in names)
        log.close()
    }

    @Test
    fun `nothing is written past the limit`() {
        val log = TestLog(folder, clock, maxBytes = 10)
        log.event("start")
        log.flush()
        assertEquals(0L, TestLog.files(folder).sumOf { it.length() })
        log.close()
    }

    @Test
    fun `a write failure does not throw`() {
        val notAFolder = File(folder, "file").apply { writeText("x") }
        val log = TestLog(notAFolder, clock)
        log.event("start")
        log.motion(2L, 1L, DoubleArray(6))
        log.flush()
        log.close()
        log.event("after")
        assertEquals("x", notAFolder.readText())
    }

    @Test
    fun `switched off nothing is written`() {
        val mode = TestMode(folder, initiallyOn = false, remember = {}, open = { TestLog(it, clock) })
        assertNull(mode.log)
        assertTrue(mode.files().isEmpty())
        mode.setEnabled(true)
        mode.log?.event("start")
        mode.log?.flush()
        assertEquals(1, mode.files().size)
        mode.setEnabled(false)
        assertNull(mode.log)
        mode.delete()
        assertTrue(mode.files().isEmpty())
    }
}
