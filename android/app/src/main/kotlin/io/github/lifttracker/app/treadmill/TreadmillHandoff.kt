// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.core.cardio.CardioHeader
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** A set of the workout in progress of the web app. */
data class SetRef(
    val workoutId: String,
    val setId: String,
)

private val UUID_PATTERN = Regex("[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}")

/** Null unless both ids are UUIDs. */
fun setRef(
    workoutId: String?,
    setId: String?,
): SetRef? {
    if (workoutId == null || setId == null) return null
    if (!UUID_PATTERN.matches(workoutId) || !UUID_PATTERN.matches(setId)) return null
    return SetRef(workoutId, setId)
}

/** What `treadmillRecording` answers (docs/app-host.md); [startedAtMs] is when the session began. */
fun recordedSetJson(
    ref: SetRef?,
    startedAtMs: Long? = null,
): String =
    if (ref == null) {
        ""
    } else {
        buildJsonObject {
            put("workout", ref.workoutId)
            put("set", ref.setId)
            startedAtMs?.let { put("started_ms", it) }
        }.toString()
    }

/** [recordedSetJson] of the running session. */
fun TreadmillRecording.recordedSetAnswer(): String = recordedSetJson(recordedSet(), state.value.startedAtMs)

/**
 * Follows a set from `treadmillOpen` to `treadmillTake` (docs/app-host.md). The reference waits
 * for a session, is bound to the one that starts, and becomes a result when that one is saved.
 * Everything is in [values], so that it survives the process.
 */
class TreadmillHandoff(
    private val values: KeyValues,
) {
    private var pending: SetRef?
        get() = values.get(KEY_PENDING)?.split(' ')?.let { setRef(it.getOrNull(0), it.getOrNull(1)) }
        set(value) = values.set(KEY_PENDING, value?.let { "${it.workoutId} ${it.setId}" })

    private var bound: Pair<String, SetRef>?
        get() {
            val parts = values.get(KEY_BOUND)?.split(' ') ?: return null
            val ref = setRef(parts.getOrNull(1), parts.getOrNull(2)) ?: return null
            return parts[0] to ref
        }
        set(value) =
            values.set(KEY_BOUND, value?.let { "${it.first} ${it.second.workoutId} ${it.second.setId}" })

    /** [runningId] is the session being recorded, which the set then belongs to. */
    fun open(
        ref: SetRef,
        runningId: String?,
    ) {
        if (runningId == null) {
            pending = ref
        } else {
            pending = null
            bound = runningId to ref
        }
    }

    /** The set that the session of [sessionId] belongs to, or null. */
    fun boundTo(sessionId: String): SetRef? = bound?.takeIf { it.first == sessionId }?.second

    /** The screen was opened by hand: no set is waiting any more. */
    fun clearPending() {
        pending = null
    }

    fun started(sessionId: String) {
        val ref = pending ?: return
        bound = sessionId to ref
        pending = null
    }

    /** The session left nothing to save: its set waits for the next one. */
    fun nothingRecorded(sessionId: String) {
        val (id, ref) = bound ?: return
        if (id != sessionId) return
        if (pending == null) pending = ref
        bound = null
    }

    fun discarded(sessionId: String) {
        pending = null
        if (bound?.first == sessionId) bound = null
    }

    /** True when there is now a result for the page. */
    fun saved(session: CardioHeader): Boolean {
        val (id, ref) = bound ?: return false
        if (id != session.id) return false
        val result =
            buildJsonObject {
                put("workout", ref.workoutId)
                put("set", ref.setId)
                put("session", session.id)
                put("duration_s", session.summary.durationS)
                put("distance_m", session.summary.distanceM)
                put("ended_at", session.endedAt.toString())
            }
        values.set(KEY_RESULT, result.toString())
        bound = null
        return true
    }

    /** The result, once; then an empty string. */
    fun take(): String {
        val result = values.get(KEY_RESULT) ?: return ""
        values.set(KEY_RESULT, null)
        return result
    }

    private companion object {
        const val KEY_PENDING = "set_pending"
        const val KEY_BOUND = "set_bound"
        const val KEY_RESULT = "set_result"
    }
}
