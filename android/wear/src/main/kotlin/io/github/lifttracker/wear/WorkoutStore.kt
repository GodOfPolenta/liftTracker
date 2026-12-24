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
 * What the workout service keeps between starts: the watch id, the event queue with the next number, the last
 * snapshot and the setting "open with the workout". Queue and snapshot writes are synchronous (`commit`), so call
 * them off the main thread.
 */
@SuppressLint("ApplySharedPref", "UseKtx")
class WorkoutStore(
    context: Context,
) {
    private val prefs = context.getSharedPreferences("workout", Context.MODE_PRIVATE)
    private val snapshotFile = AtomicFile(File(context.filesDir, "workout-snapshot.json"))

    init {
        // Left by the versions that counted reps.
        AtomicFile(File(context.filesDir, "rep-shapes.json")).delete()
    }

    /** Random, made at first launch. */
    val watchId: ByteArray by lazy {
        prefs.getString(KEY_ID, null)?.hexToByteArray()
            ?: ByteArray(WatchProtocol.WATCH_ID_BYTES)
                .also(SecureRandom()::nextBytes)
                .also { prefs.edit().putString(KEY_ID, it.toHexString()).commit() }
    }

    /** The watch waits for the phone and opens by itself. */
    var openWithWorkout: Boolean
        get() = prefs.getBoolean(KEY_OPEN_WITH_WORKOUT, true)
        set(value) = prefs.edit().putBoolean(KEY_OPEN_WITH_WORKOUT, value).apply()

    /** The app has been opened at least once. */
    val opened: Boolean get() = prefs.contains(KEY_ID)

    /** When the workout was used last, wall clock. */
    var usedAtMs: Long
        get() = prefs.getLong(KEY_USED_AT, 0)
        set(value) = prefs.edit().putLong(KEY_USED_AT, value).apply()

    /** Id of the workout shown last. */
    var shownWorkout: String?
        get() = prefs.getString(KEY_SHOWN, null)
        set(value) = prefs.edit().putString(KEY_SHOWN, value).apply()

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

    fun loadSnapshot(): String? = read(snapshotFile)

    fun saveSnapshot(json: String) = write(snapshotFile, json)

    private fun read(file: AtomicFile): String? =
        try {
            file.readFully().decodeToString()
        } catch (_: IOException) {
            null
        }

    private fun write(
        file: AtomicFile,
        json: String,
    ) {
        var stream: java.io.FileOutputStream? = null
        try {
            stream = file.startWrite()
            stream.write(json.encodeToByteArray())
            file.finishWrite(stream)
        } catch (_: IOException) {
            // The next write tries again; what is in memory is still used.
            stream?.let(file::failWrite)
        }
    }

    private companion object {
        const val KEY_ID = "watch_id"
        const val KEY_NEXT_SEQ = "next_seq"
        const val KEY_EVENTS = "events"
        const val KEY_OPEN_WITH_WORKOUT = "open_with_workout"
        const val KEY_USED_AT = "used_at"
        const val KEY_SHOWN = "shown_workout"
    }
}
