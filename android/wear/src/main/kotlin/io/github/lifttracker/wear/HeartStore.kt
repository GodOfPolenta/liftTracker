// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.content.Context
import android.util.AtomicFile
import io.github.lifttracker.core.watch.HeartBuffer
import io.github.lifttracker.core.watch.HeartEntry
import java.io.File
import java.io.FileOutputStream
import java.io.IOException

/**
 * The heart rate samples not yet acknowledged, on storage: a new one is appended, the file is written again only
 * when some are dropped. Call it off the main thread.
 */
class HeartStore(
    context: Context,
) {
    private val file = File(context.filesDir, "workout-heart.jsonl")
    private val atomic = AtomicFile(file)

    /** Also writes the file again, so that nothing is appended to a line broken by a kill. */
    fun load(): HeartBuffer {
        val buffer =
            try {
                HeartBuffer.parse(atomic.readFully().decodeToString())
            } catch (_: IOException) {
                HeartBuffer()
            }
        save(buffer)
        return buffer
    }

    /** Survives the process being killed as soon as it returns. */
    fun append(entry: HeartEntry): Boolean =
        try {
            FileOutputStream(file, true).use { it.write(HeartBuffer.line(entry).encodeToByteArray()) }
            true
        } catch (_: IOException) {
            false
        }

    fun save(buffer: HeartBuffer) {
        var stream: FileOutputStream? = null
        try {
            stream = atomic.startWrite()
            stream.write(buffer.serialise().encodeToByteArray())
            atomic.finishWrite(stream)
        } catch (_: IOException) {
            // The old file stays; its samples are acknowledged again later.
            stream?.let(atomic::failWrite)
        }
    }
}
