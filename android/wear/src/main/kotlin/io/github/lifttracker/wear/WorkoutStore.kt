// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.annotation.SuppressLint
import android.content.Context
import android.util.AtomicFile
import io.github.lifttracker.core.watch.EventQueue
import io.github.lifttracker.core.watch.WatchProtocol
import java.io.File
import java.io.IOException
import java.security.SecureRandom

/**
 * What the workout service keeps between starts: the watch id, the event queue with the next number, and the
 * last snapshot. Writes are synchronous (`commit`), so call it off the main thread.
 */
@SuppressLint("ApplySharedPref", "UseKtx")
class WorkoutStore(
    context: Context,
) {
    private val prefs = context.getSharedPreferences("workout", Context.MODE_PRIVATE)
    private val snapshotFile = AtomicFile(File(context.filesDir, "workout-snapshot.json"))

    /** Random, made at first launch. */
    val watchId: ByteArray by lazy {
        prefs.getString(KEY_ID, null)?.hexToByteArray()
            ?: ByteArray(WatchProtocol.WATCH_ID_BYTES)
                .also(SecureRandom()::nextBytes)
                .also { prefs.edit().putString(KEY_ID, it.toHexString()).commit() }
    }

    fun loadQueue(): EventQueue {
        val events =
            prefs
                .getString(KEY_EVENTS, null)
                ?.let { runCatching { EventQueue.parseEvents(it) }.getOrNull() }
                .orEmpty()
        return EventQueue(prefs.getLong(KEY_NEXT_SEQ, 1), events)
    }

    fun saveQueue(queue: EventQueue) {
        prefs
            .edit()
            .putLong(KEY_NEXT_SEQ, queue.nextSeq)
            .putString(KEY_EVENTS, queue.message(watchId.toHexString()))
            .commit()
    }

    fun loadSnapshot(): String? =
        try {
            snapshotFile.readFully().decodeToString()
        } catch (_: IOException) {
            null
        }

    fun saveSnapshot(json: String) {
        var stream: java.io.FileOutputStream? = null
        try {
            stream = snapshotFile.startWrite()
            stream.write(json.encodeToByteArray())
            snapshotFile.finishWrite(stream)
        } catch (_: IOException) {
            // The next snapshot tries again; the one in memory is still shown.
            stream?.let(snapshotFile::failWrite)
        }
    }

    private companion object {
        const val KEY_ID = "watch_id"
        const val KEY_NEXT_SEQ = "next_seq"
        const val KEY_EVENTS = "events"
    }
}
