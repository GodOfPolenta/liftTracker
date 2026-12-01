// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.recording

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class RecordingArchiveTest {
    @TempDir
    lateinit var tmp: File

    private val meta =
        RecordingMeta(
            recordingId = "0193abcd-1111-7222-8333-444455556666",
            createdBy = CreatedBy("lifttracker-android", "0.0.1"),
            phoneClock = PhoneClock(1, "2026-11-30T09:15:00.000Z"),
            sensorConfig = "wrist",
            sensors = emptyList(),
        )

    private fun zipWith(
        name: String,
        content: String?,
    ): File {
        val file = File(tmp, "x.lt-rec.zip")
        ZipOutputStream(file.outputStream()).use { zip ->
            if (content != null) {
                zip.putNextEntry(ZipEntry(name))
                zip.write(content.toByteArray())
                zip.closeEntry()
            }
        }
        return file
    }

    @Test
    fun `reads the id from a zip made by the writer, not from the file name`() {
        val target = File(tmp, "renamed-by-someone.lt-rec.zip")
        RecordingWriter(File(tmp, "work")).finish(meta, target)
        assertEquals(meta.recordingId, RecordingArchive.readRecordingId(target))
    }

    @Test
    fun `missing meta, bad json, missing field and non-zip give null`() {
        assertNull(RecordingArchive.readRecordingId(zipWith("other.json", "{}")))
        assertNull(RecordingArchive.readRecordingId(zipWith("meta.json", "not json")))
        assertNull(RecordingArchive.readRecordingId(zipWith("meta.json", """{"format_version":1}""")))
        assertNull(RecordingArchive.readRecordingId(zipWith("meta.json", """{"recording_id":7}""")))
        val plain = File(tmp, "plain.lt-rec.zip").apply { writeText("hello") }
        assertNull(RecordingArchive.readRecordingId(plain))
        assertNull(RecordingArchive.readRecordingId(File(tmp, "absent.lt-rec.zip")))
    }
}
