// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.recording

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File
import java.util.zip.ZipFile

class RecordingWriterTest {
    @TempDir
    lateinit var tmp: File

    private val meta =
        RecordingMeta(
            recordingId = "0193abcd",
            createdBy = CreatedBy("lifttracker-android", "0.0.1"),
            phoneClock = PhoneClock(123, "2026-11-30T09:15:00.000Z"),
            sensorConfig = "wrist",
            sensors =
                listOf(
                    RecordedSensor(
                        hardwareId = "021122334455",
                        name = "LiftTracker-W-4455",
                        role = "left_wrist",
                        firmwareVersion = "0.0.1",
                        protocolVersion = 1,
                        config = SensorConfigValues(100, 16, 2000, 0, 10),
                        mounting = Mounting("wrist", "left"),
                    ),
                ),
        )

    @Test
    fun `zip holds meta, little-endian packet records and jsonl lines`() {
        val work = File(tmp, "work")
        val writer = RecordingWriter(work)
        writer.packet("021122334455", 0x0102030405060708L, byteArrayOf(9, 8, 7))
        writer.sync("021122334455", SyncLine(1, 3, 17, 98765))
        writer.event("""{"t_ns":5,"type":"user_mark"}""")
        val target = File(tmp, RecordingWriter.fileName("20261130T091500Z", meta.recordingId))
        writer.finish(meta, target)

        assertEquals("20261130T091500Z_abcd.lt-rec.zip", target.name)
        assertFalse(work.exists())
        ZipFile(target).use { zip ->
            val names = zip.entries().toList().map { it.name }
            assertEquals(
                listOf("meta.json", "events.jsonl", "sensors/021122334455.bin", "sync/021122334455.jsonl"),
                names,
            )
            val bin = zip.getInputStream(zip.getEntry("sensors/021122334455.bin")).readBytes()
            assertArrayEquals(byteArrayOf(8, 7, 6, 5, 4, 3, 2, 1, 3, 0, 9, 8, 7), bin)
            val metaJson = Json.parseToJsonElement(zip.getInputStream(zip.getEntry("meta.json")).reader().readText())
            assertEquals(1, metaJson.jsonObject["format_version"]!!.jsonPrimitive.int)
            val sync = zip.getInputStream(zip.getEntry("sync/021122334455.jsonl")).reader().readText()
            assertEquals("""{"t0_ns":1,"t1_ns":3,"token":17,"sensor_time_us":98765}""" + "\n", sync)
        }
    }
}
