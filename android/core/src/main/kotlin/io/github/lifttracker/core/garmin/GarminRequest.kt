// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

import io.github.lifttracker.core.watch.EventQueue
import io.github.lifttracker.core.watch.HeartBuffer
import io.github.lifttracker.core.watch.HeartEntry
import io.github.lifttracker.core.watch.HeartSample
import io.github.lifttracker.core.watch.LiveReading
import io.github.lifttracker.core.watch.WatchEvent
import io.github.lifttracker.core.watch.WatchEventType
import io.github.lifttracker.core.watch.WatchLive
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.longOrNull

/** The body of a request, turned into the messages of `docs/watch-protocol.md`. */
data class GarminRequest(
    /** The `v` of the last answer the watch holds. */
    val v: Long,
    /** Events, heart rate samples and live value, each only when there is something. */
    val messages: List<String>,
) {
    companion object {
        /**
         * Null when [body] is not as in `docs/garmin.md`. [watch] is the id of the sender, [nowMs] the time of
         * arrival.
         */
        fun parse(
            body: ByteArray,
            watch: String,
            nowMs: Long,
        ): GarminRequest? =
            try {
                read(Json.parseToJsonElement(body.decodeToString(throwOnInvalidSequence = true)), watch, nowMs)
            } catch (_: IllegalArgumentException) {
                null
            } catch (_: CharacterCodingException) {
                null
            } catch (_: StackOverflowError) {
                // Brackets nested thousands deep.
                null
            }
    }
}

private const val NONE = -1L
private const val EVENT_FIELDS = 8

// Where each field of an event is.
private const val SEQ = 0
private const val TYPE = 1
private const val WORKOUT = 2
private const val SET = 3
private const val AT = 4
private const val LOAD = 5
private const val REPS = 6
private const val HELD = 7
private const val MS_PER_S = 1_000L
private const val THOUSANDTHS = 1_000.0

/** Far beyond any date, and small enough to count in milliseconds. */
private const val MAX_TIME_S = 100_000_000_000L

private val types = mapOf("d" to WatchEventType.DONE, "u" to WatchEventType.UNDO, "s" to WatchEventType.START)

private fun read(
    root: JsonElement,
    watch: String,
    nowMs: Long,
): GarminRequest {
    require(root is JsonObject)
    val v = whole(root["v"])
    require(v >= 0)
    val events = events(root["e"])
    val heart = heart(root)
    val bpm = root["b"]?.let(::whole) ?: NONE
    require(bpm == NONE || bpm in 1..Int.MAX_VALUE) { "b" }
    return GarminRequest(
        v,
        listOfNotNull(
            if (events.isEmpty()) null else EventQueue(events = events).message(watch),
            HeartBuffer(entries = heart).message(watch),
            if (bpm == NONE) null else WatchLive.message(watch, LiveReading(bpm.toInt(), nowMs)),
        ),
    )
}

private fun events(element: JsonElement?): List<WatchEvent> {
    if (element == null) return emptyList()
    require(element is JsonArray && element.size <= GarminProtocol.MAX_EVENTS) { "e" }
    val events = element.map(::event)
    require(events.zipWithNext().all { (a, b) -> a.seq < b.seq }) { "seq" }
    return events
}

/** `[seq, type, workout, set, at, load, reps, held]`. */
private fun event(element: JsonElement): WatchEvent {
    require(element is JsonArray && element.size == EVENT_FIELDS) { "event" }
    val seq = whole(element[SEQ])
    require(seq >= 1) { "seq" }
    val type = requireNotNull(types[text(element[TYPE])]) { "type" }
    val atMs = time(element[AT]) * MS_PER_S
    val event = WatchEvent(seq, text(element[WORKOUT]), text(element[SET]), type, atMs)
    val load = optional(element[LOAD])
    val reps = optional(element[REPS])
    val held = optional(element[HELD])
    if (type != WatchEventType.DONE) return event
    return event.copy(load = load?.let { it / THOUSANDTHS }, reps = reps?.toInt(), durationS = held?.toInt())
}

private fun heart(root: JsonObject): List<HeartEntry> {
    val element = root["h"] ?: return emptyList()
    require(element is JsonArray && element.size % 2 == 0) { "h" }
    require(element.size <= 2 * GarminProtocol.MAX_HEART_SAMPLES) { "h" }
    if (element.isEmpty()) return emptyList()
    val workout = text(requireNotNull(root["hw"]) { "hw" })
    val samples =
        element.chunked(2).map { (at, bpm) ->
            val value = whole(bpm)
            require(value in 1..Int.MAX_VALUE) { "bpm" }
            HeartEntry(workout, HeartSample(time(at), value.toDouble()))
        }
    require(samples.zipWithNext().all { (a, b) -> a.sample.time < b.sample.time }) { "h" }
    return samples
}

private fun whole(element: JsonElement?): Long {
    val primitive = element as? JsonPrimitive
    return requireNotNull(primitive?.takeIf { !it.isString }?.longOrNull) { "number" }
}

/** `-1` is none. */
private fun optional(element: JsonElement): Long? {
    val number = whole(element)
    require(number == NONE || number in 0..Int.MAX_VALUE) { "number" }
    return number.takeIf { it != NONE }
}

private fun time(element: JsonElement): Long = whole(element).also { require(it in 1..MAX_TIME_S) { "time" } }

private fun text(element: JsonElement): String {
    val primitive = element as? JsonPrimitive
    require(primitive != null && primitive.isString && primitive.content.isNotEmpty()) { "text" }
    return primitive.content
}
