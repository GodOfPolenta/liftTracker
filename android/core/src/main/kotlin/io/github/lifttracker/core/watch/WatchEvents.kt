// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

enum class WatchEventType(
    val wire: String,
) {
    DONE("done"),
    UNDO("undo"),
}

data class WatchEvent(
    val seq: Long,
    val workout: String,
    val set: String,
    val type: WatchEventType,
    val atMs: Long,
    /** Of a `done` only. */
    val load: Double? = null,
    val reps: Int? = null,
    /** The reps the watch counted, whatever was confirmed. */
    val counted: Int? = null,
    /** Start of the first counted rep (Unix time, ms). */
    val startedMs: Long? = null,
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
        counted: Int? = null,
        startedMs: Long? = null,
    ) = add(WatchEvent(nextSeq, workout, set, WatchEventType.DONE, atMs, load, reps, counted, startedMs))

    fun undo(
        workout: String,
        set: String,
        atMs: Long,
    ) = add(WatchEvent(nextSeq, workout, set, WatchEventType.UNDO, atMs))

    /** Drops the events up to [seq], as the snapshot's `acks` says; null keeps everything. */
    fun acknowledge(seq: Long?): EventQueue =
        if (seq == null) {
            this
        } else {
            // Never reuse a number the web app has already seen: it would skip the event.
            EventQueue(maxOf(nextSeq, seq + 1), events.filter { it.seq > seq })
        }

    /** The events message of `docs/watch-protocol.md`. */
    fun message(watch: String): String =
        buildJsonObject {
            put("schema", WatchProtocol.EVENTS_SCHEMA)
            put("watch", watch)
            putJsonArray("events") {
                events.forEach { e ->
                    addJsonObject {
                        put("seq", e.seq)
                        put("workout", e.workout)
                        put("set", e.set)
                        put("type", e.type.wire)
                        if (e.type == WatchEventType.DONE) {
                            put("load", e.load?.let(::plainNumber) ?: JsonPrimitive(null as Number?))
                            put("reps", e.reps)
                            e.counted?.let { put("counted", it) }
                            e.startedMs?.let { put("started_ms", it) }
                        }
                        put("at_ms", e.atMs)
                    }
                }
            }
        }.toString()

    private fun add(event: WatchEvent) = EventQueue(nextSeq + 1, events + event)

    companion object {
        /** Reads the events of a stored message; throws [IllegalArgumentException] when it is malformed. */
        fun parseEvents(json: String): List<WatchEvent> =
            Json.parseToJsonElement(json).obj().array("events").map { element ->
                val o = element.obj()
                WatchEvent(
                    seq = requireNotNull((o.value("seq") as? JsonPrimitive)?.longOrNull),
                    workout = requireNotNull(o.text("workout")),
                    set = requireNotNull(o.text("set")),
                    type = requireNotNull(WatchEventType.entries.find { it.wire == o.text("type") }),
                    atMs = requireNotNull((o.value("at_ms") as? JsonPrimitive)?.longOrNull),
                    load = o.number("load"),
                    reps = o.number("reps")?.toInt(),
                    counted = o.number("counted")?.toInt(),
                    startedMs = (o.value("started_ms") as? JsonPrimitive)?.longOrNull,
                )
            }
    }
}
