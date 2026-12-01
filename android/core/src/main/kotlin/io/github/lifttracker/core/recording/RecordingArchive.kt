// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.recording

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import java.io.IOException
import java.util.zip.ZipException
import java.util.zip.ZipFile

/** Reads what identifies a finished `.lt-rec.zip` (`docs/recording-format.md`) from the archive itself. */
object RecordingArchive {
    private const val META_ENTRY = "meta.json"
    private const val ID_FIELD = "recording_id"

    /**
     * The `recording_id` of `meta.json` inside [file], or null when the file is not a readable recording archive.
     * The file name is never used: it only holds the last characters of the id.
     */
    fun readRecordingId(file: File): String? =
        try {
            ZipFile(file).use { zip ->
                val entry = zip.getEntry(META_ENTRY) ?: return null
                val text = zip.getInputStream(entry).use { it.readBytes().toString(Charsets.UTF_8) }
                Json
                    .parseToJsonElement(text)
                    .jsonObject[ID_FIELD]
                    ?.jsonPrimitive
                    ?.takeIf { it.isString }
                    ?.content
                    ?.takeIf { it.isNotBlank() }
            }
        } catch (_: IOException) {
            null
        } catch (_: ZipException) {
            null
        } catch (_: IllegalArgumentException) {
            // Malformed JSON (SerializationException) or a field of the wrong type.
            null
        }
}
