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
 * snapshot, the routines, the workout started here and the setting "open with the workout". Queue and file writes
 * are synchronous (`commit`), so call them off the main thread.
 */
@SuppressLint("ApplySharedPref", "UseKtx")
@Suppress("TooManyFunctions")
class WorkoutStore(
    context: Context,
) {
    private val prefs = context.getSharedPreferences("workout", Context.MODE_PRIVATE)
    private val snapshotFile = AtomicFile(File(context.filesDir, "workout-snapshot.json"))

    private val routinesFile = AtomicFile(File(context.filesDir, "workout-routines.json"))
    private val ownFile = AtomicFile(File(context.filesDir, "workout-own.json"))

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

    /** Whether routines were received, without reading them. */
    val hasRoutines: Boolean get() = routinesFile.baseFile.exists()

    fun loadRoutines(): String? = read(routinesFile)

    fun saveRoutines(json: String) = write(routinesFile, json)

    /** The workout started on this watch, as a snapshot. */
    fun loadOwn(): String? = read(ownFile)

    fun saveOwn(json: String) = write(ownFile, json)

    fun deleteOwn() = ownFile.delete()

    /** Prepared workouts started since the routines were made: their id and when. */
    var begun: Map<String, Long>
        get() =
            prefs
                .getStringSet(KEY_BEGUN, null)
                .orEmpty()
                .mapNotNull { line ->
                    line.substringBefore(' ').toLongOrNull()?.let { line.substringAfter(' ') to it }
                }.toMap()
        set(value) {
            prefs.edit().putStringSet(KEY_BEGUN, value.map { (id, atMs) -> "$atMs $id" }.toSet()).commit()
        }

    /** Cardio sets whose distance goal has been signalled, so that it is signalled once; the last few are kept. */
    var goalsSignalled: List<String>
        get() = prefs.getString(KEY_GOALS, null)?.split(' ').orEmpty()
        set(value) = prefs.edit().putString(KEY_GOALS, value.takeLast(GOALS_KEPT).joinToString(" ")).apply()

    /** The person has opened the question on finishing: the hint is no longer needed. */
    var finishLearned: Boolean
        get() = prefs.getBoolean(KEY_FINISH_LEARNED, false)
        set(value) = prefs.edit().putBoolean(KEY_FINISH_LEARNED, value).apply()

    /** The person has opened the list of the workout: its hint is no longer needed. */
    var listLearned: Boolean
        get() = prefs.getBoolean(KEY_LIST_LEARNED, false)
        set(value) = prefs.edit().putBoolean(KEY_LIST_LEARNED, value).apply()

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
        const val KEY_BEGUN = "begun_routines"
        const val KEY_FINISH_LEARNED = "finish_learned"
        const val KEY_LIST_LEARNED = "list_learned"
        const val KEY_GOALS = "cardio_goals"
        const val GOALS_KEPT = 20
    }
}
