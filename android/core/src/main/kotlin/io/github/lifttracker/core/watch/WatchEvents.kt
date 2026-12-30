// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonArray
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlin.math.round

enum class WatchEventType(
    val wire: String,
) {
    DONE("done"),
    UNDO("undo"),

    /** The time of a timed set starts; `at_ms` is that moment. */
    START("start"),

    /** A prepared workout is started on the watch. */
    BEGIN("begin"),

    /** The workout is finished on the watch. */
    END("end"),
}

data class WatchEvent(
    val seq: Long,
    val workout: String,
    /** Null for `begin` and `end`, which are of the whole workout. */
    val set: String?,
    val type: WatchEventType,
    val atMs: Long,
    /** Of a `done` only. */
    val load: Double? = null,
    val reps: Int? = null,
    /** The pushes measured, per rep; empty when the set was not measured. */
    val pushes: List<WatchPush> = emptyList(),
    /** Of the `done` of a timed set: the whole seconds held. */
    val durationS: Int? = null,
    /** Of a `begin`: the id of the prepared workout that was copied. */
    val from: String? = null,
    /** Of a `begin`: the new ids of the sets, in the order of the prepared ones. */
    val sets: List<String> = emptyList(),
)

/** One push of a set; [startMs] is Unix time. */
data class WatchPush(
    val startMs: Long,
    val durationS: Double,
    val strokeM: Double,
)

/**
 * The events not yet acknowledged, oldest first, and the number of the next one. Both are stored before an
 * event is sent.
 */
data class EventQueue(
    val nextSeq: Long = 1,
    val events: List<WatchEvent> = emptyList(),
) {
    fun done(
        workout: String,
        set: String,
        load: Double?,
        reps: Int?,
        atMs: Long,
        pushes: List<WatchPush> = emptyList(),
        durationS: Int? = null,
    ) = add(WatchEvent(nextSeq, workout, set, WatchEventType.DONE, atMs, load, reps, pushes, durationS))

    /** [atMs] is when the time starts, which can be after now. */
    fun start(
        workout: String,
        set: String,
        atMs: Long,
    ) = add(WatchEvent(nextSeq, workout, set, WatchEventType.START, atMs))

    fun undo(
        workout: String,
        set: String,
        atMs: Long,
    ) = add(WatchEvent(nextSeq, workout, set, WatchEventType.UNDO, atMs))

    /** The copy [workout] of the prepared workout [from] is started, with [sets] as the ids of its sets. */
    fun begin(
        workout: String,
        from: String,
        sets: List<String>,
        atMs: Long,
    ) = add(WatchEvent(nextSeq, workout, null, WatchEventType.BEGIN, atMs, from = from, sets = sets))

    fun end(
        workout: String,
        atMs: Long,
    ) = add(WatchEvent(nextSeq, workout, null, WatchEventType.END, atMs))

    /** Drops the events up to [seq], as the snapshot's `acks` says; null keeps everything. */
    fun acknowledge(seq: Long?): EventQueue =
        if (seq == null) {
            this
        } else {
            // Never reuse a number the web app has already seen: it would skip the event.
            EventQueue(maxOf(nextSeq, seq + 1), events.filter { it.seq > seq })
        }

    /** The events message of `docs/watch-protocol.md`; [routinesMadeMs] is that of the routines the watch holds. */
    fun message(
        watch: String,
        routinesMadeMs: Long? = null,
    ): String =
        buildJsonObject {
            put("schema", WatchProtocol.EVENTS_SCHEMA)
            put("watch", watch)
            routinesMadeMs?.let { put("routines", it) }
            putJsonArray("events") {
                events.forEach { e ->
                    addJsonObject {
                        put("seq", e.seq)
                        put("workout", e.workout)
                        e.set?.let { put("set", it) }
                        put("type", e.type.wire)
                        if (e.type == WatchEventType.DONE) {
                            put("load", e.load?.let(::plainNumber) ?: JsonPrimitive(null as Number?))
                            put("reps", e.reps)
                            if (e.pushes.isNotEmpty()) put("pushes", pushesJson(e.pushes))
                            e.durationS?.let { put("duration_s", it) }
                        }
                        e.from?.let { put("from", it) }
                        if (e.type == WatchEventType.BEGIN) putJsonArray("sets") { e.sets.forEach { add(it) } }
                        put("at_ms", e.atMs)
                    }
                }
            }
        }.toString()

    private fun add(event: WatchEvent) = EventQueue(nextSeq + 1, events + event)

    companion object {
        /** Reads the events of a stored message; throws [IllegalArgumentException] when it is malformed. */
        fun parseEvents(json: String): List<WatchEvent> =
            Json
                .parseToJsonElement(json)
                .obj()
                .array("events")
                .map { event(it.obj()) }
    }
}

private fun event(o: JsonObject): WatchEvent {
    val type = requireNotNull(WatchEventType.entries.find { it.wire == o.text("type") })
    val ofSet = type != WatchEventType.BEGIN && type != WatchEventType.END
    val begin = type == WatchEventType.BEGIN
    return WatchEvent(
        seq = requireNotNull((o.value("seq") as? JsonPrimitive)?.longOrNull),
        workout = requireNotNull(o.text("workout")),
        set = if (ofSet) requireNotNull(o.text("set")) else null,
        type = type,
        atMs = requireNotNull((o.value("at_ms") as? JsonPrimitive)?.longOrNull),
        load = o.number("load"),
        reps = o.number("reps")?.toInt(),
        pushes =
            o
                .value("pushes")
                ?.array()
                ?.map(::push)
                .orEmpty(),
        durationS = o.number("duration_s")?.toInt(),
        from = if (begin) requireNotNull(o.text("from")) else null,
        sets = if (begin) o.array("sets").map(::setId) else emptyList(),
    )
}

private fun setId(element: JsonElement): String {
    val id = element as? JsonPrimitive
    require(id != null && id.isString) { "sets" }
    return id.content
}

private const val PUSH_FIELDS = 3
private const val DURATION_STEPS_PER_S = 100.0
private const val STROKE_STEPS_PER_M = 1_000.0

/** `[[start ms, duration s, stroke m], …]`, to 10 ms and 1 mm. */
private fun pushesJson(pushes: List<WatchPush>) =
    buildJsonArray {
        pushes.forEach {
            addJsonArray {
                add(it.startMs)
                add(plainNumber(round(it.durationS * DURATION_STEPS_PER_S) / DURATION_STEPS_PER_S))
                add(plainNumber(round(it.strokeM * STROKE_STEPS_PER_M) / STROKE_STEPS_PER_M))
            }
        }
    }

private fun push(element: JsonElement): WatchPush {
    val row = element.array()
    require(row.size == PUSH_FIELDS) { "pushes" }
    val (start, duration, stroke) = row.map { it as? JsonPrimitive }
    return WatchPush(
        startMs = requireNotNull(start?.longOrNull) { "pushes" },
        durationS = requireNotNull(duration?.doubleOrNull) { "pushes" },
        strokeM = requireNotNull(stroke?.doubleOrNull) { "pushes" },
    )
}
