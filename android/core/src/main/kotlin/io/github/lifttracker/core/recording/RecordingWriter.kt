// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.recording

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.BufferedOutputStream
import java.io.DataOutputStream
import java.io.File
import java.io.OutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/**
 * Writes a sensor recording (`docs/recording-format.md`). Data goes to files in
 * [workDir] while recording; [finish] packs them with `meta.json` into the ZIP.
 * Not thread-safe: call it from one thread or coroutine.
 */
class RecordingWriter(
    private val workDir: File,
) {
    private val json = Json { encodeDefaults = true }
    private val prettyJson =
        Json {
            encodeDefaults = true
            prettyPrint = true
        }
    private val packetStreams = mutableMapOf<String, DataOutputStream>()
    private val lineStreams = mutableMapOf<String, OutputStream>()

    init {
        workDir.mkdirs()
    }

    /** Appends one `data` notification as received, with its phone receive time. */
    fun packet(
        hardwareId: String,
        rxNs: Long,
        packet: ByteArray,
    ) {
        val out = packetStreams.getOrPut(hardwareId) { DataOutputStream(open("sensors/$hardwareId.bin")) }
        // DataOutputStream is big-endian; the format is little-endian.
        out.writeLong(java.lang.Long.reverseBytes(rxNs))
        out.writeShort(
            java.lang.Short
                .reverseBytes(packet.size.toShort())
                .toInt(),
        )
        out.write(packet)
    }

    fun sync(
        hardwareId: String,
        line: SyncLine,
    ) = line("sync/$hardwareId.jsonl", json.encodeToString(line))

    fun status(
        hardwareId: String,
        line: StatusLine,
    ) = line("status/$hardwareId.jsonl", json.encodeToString(line))

    /** One line of `events.jsonl`, already encoded as a JSON object. */
    fun event(jsonObject: String) = line("events.jsonl", jsonObject)

    /** Closes the data files and writes the ZIP. The work directory is deleted afterwards. */
    fun finish(
        meta: RecordingMeta,
        target: File,
    ) {
        (packetStreams.values + lineStreams.values).forEach { it.close() }
        packetStreams.clear()
        lineStreams.clear()
        ZipOutputStream(BufferedOutputStream(target.outputStream())).use { zip ->
            zip.putNextEntry(ZipEntry("meta.json"))
            zip.write(prettyJson.encodeToString(meta).toByteArray())
            zip.closeEntry()
            workDir
                .walkTopDown()
                .filter { it.isFile }
                .sortedBy { it.relativeTo(workDir).invariantSeparatorsPath }
                .forEach { file ->
                    zip.putNextEntry(ZipEntry(file.relativeTo(workDir).invariantSeparatorsPath))
                    file.inputStream().use { it.copyTo(zip) }
                    zip.closeEntry()
                }
        }
        workDir.deleteRecursively()
    }

    /** Stops without writing a ZIP and deletes what was written. */
    fun discard() {
        (packetStreams.values + lineStreams.values).forEach { it.close() }
        packetStreams.clear()
        lineStreams.clear()
        workDir.deleteRecursively()
    }

    private fun line(
        path: String,
        text: String,
    ) {
        val out = lineStreams.getOrPut(path) { open(path) }
        out.write((text + "\n").toByteArray())
    }

    private fun open(path: String): OutputStream {
        val file = File(workDir, path)
        file.parentFile.mkdirs()
        return BufferedOutputStream(file.outputStream())
    }

    companion object {
        /** `<started_at>_<short-id>.lt-rec.zip`, e.g. `20261130T091500Z_3f2a.lt-rec.zip`. */
        fun fileName(
            startedAtCompactUtc: String,
            recordingId: String,
        ) = "${startedAtCompactUtc}_${recordingId.takeLast(SHORT_ID_LENGTH)}.lt-rec.zip"

        private const val SHORT_ID_LENGTH = 4
    }
}
