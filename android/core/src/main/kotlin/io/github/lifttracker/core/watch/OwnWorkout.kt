// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import io.github.lifttracker.core.id.UuidV7
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** A workout started on the watch: a copy of a prepared one with new ids. */
data class BegunWorkout(
    val workout: SnapshotWorkout,
    /** The new ids of the sets, in the order of the prepared ones. */
    val setIds: List<String>,
    /** The copy as a snapshot, to store; read back with [WatchSnapshot.parse]. */
    val snapshot: String,
)

/** `docs/watch-protocol.md`, "Starting on the watch". */
object OwnWorkout {
    /** The copy of [routine] started at [atMs] on the watch [watch]. */
    fun copy(
        routine: PreparedRoutine,
        watch: String,
        atMs: Long,
        newId: () -> String = { UuidV7.generate(atMs) },
    ): BegunWorkout {
        val id = newId()
        // Entries of one set differ only after the colon: they stay together under one new id.
        val news = mutableMapOf<String, String>()
        val setIds =
            routine.workout.sets.map { set ->
                val whole = set.id.substringBefore(':')
                news.getOrPut(whole, newId) + set.id.removePrefix(whole)
            }
        val sets =
            routine.json.array("sets").mapIndexed { index, set ->
                JsonObject(set.obj() + mapOf("id" to JsonPrimitive(setIds[index]), "done" to JsonPrimitive(false)))
            }
        val workout =
            JsonObject(
                routine.json +
                    mapOf(
                        "id" to JsonPrimitive(id),
                        "sets" to JsonArray(sets),
                        "rest_end_ms" to JsonNull,
                        "started_ms" to JsonPrimitive(atMs),
                        "can_end" to JsonPrimitive(true),
                        "begun_on" to JsonPrimitive(watch),
                    ),
            )
        val snapshot =
            buildJsonObject {
                put("schema", WatchProtocol.SNAPSHOT_SCHEMA)
                put("workout", workout)
            }.toString()
        return BegunWorkout(requireNotNull(WatchSnapshot.parse(snapshot)?.workout), setIds, snapshot)
    }
}

/** Which workout the watch shows: its own copy, or that of the last snapshot. */
object WatchShown {
    /**
     * Whether the `begin` of [own] is still to be acknowledged: until then the copy is shown; after it, the copy
     * is of no more use.
     */
    fun ownPending(
        own: SnapshotWorkout,
        snapshot: WatchSnapshot?,
        queue: EventQueue,
        watch: String,
    ): Boolean = pendingBegins(snapshot, queue, watch).any { it.workout == own.id }

    /**
     * What is shown, or null without a workout. While a `begin` is not acknowledged the workout of a snapshot is
     * not shown: the one started here is later. A workout with an `end` in the queue is not shown.
     */
    fun view(
        snapshot: WatchSnapshot?,
        own: SnapshotWorkout?,
        queue: EventQueue,
        watch: String,
    ): WatchView? {
        val begins = pendingBegins(snapshot, queue, watch)
        val mine = begins.isNotEmpty()
        val workout = (if (mine) own?.takeIf { w -> begins.any { it.workout == w.id } } else snapshot?.workout)
        if (workout == null || queue.events.any { it.type == WatchEventType.END && it.workout == workout.id }) {
            return null
        }
        val shown = WatchSnapshot(snapshot?.acks.orEmpty(), workout)
        return WatchWorkout.view(shown, queue, watch)?.copy(own = mine)
    }

    private fun pendingBegins(
        snapshot: WatchSnapshot?,
        queue: EventQueue,
        watch: String,
    ): List<WatchEvent> {
        val ack = snapshot?.acks?.get(watch) ?: 0
        return queue.events.filter { it.type == WatchEventType.BEGIN && it.seq > ack }
    }
}
