// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.health

import kotlinx.serialization.json.JsonPrimitive

/** Body of one `POST /api/v1/health/records`. */
data class HealthRequest(
    val json: String,
    val records: Int,
    val deletions: Int,
)

data class HealthRequests(
    val requests: List<HealthRequest>,
    /** Records left out: refused by [HealthRules] or too big for any request. */
    val skipped: Int,
)

/** Splits a delta into requests of at most 1000 entries and 2 MB each. */
object HealthBatches {
    const val MAX_ENTRIES = 1000
    const val MAX_BYTES = 2 * 1024 * 1024

    private const val HEAD = "{\"records\":["
    private const val MIDDLE = "],\"deleted_ids\":["
    private const val TAIL = "]}"
    private val ENVELOPE = HEAD.length + MIDDLE.length + TAIL.length

    fun of(
        delta: HealthDelta,
        maxEntries: Int = MAX_ENTRIES,
        maxBytes: Int = MAX_BYTES,
    ): HealthRequests {
        val batch = Batch(maxEntries, maxBytes)
        var skipped = 0
        delta.records.forEach { raw ->
            val json = HealthRules.sanitize(raw)?.let { HealthJson.record(it).toString() }
            if (json == null || !batch.add(json, deletion = false)) skipped++
        }
        delta.deletedIds.forEach { batch.add(JsonPrimitive(it).toString(), deletion = true) }
        return HealthRequests(batch.finish(), skipped)
    }

    private class Batch(
        private val maxEntries: Int,
        private val maxBytes: Int,
    ) {
        private val done = mutableListOf<HealthRequest>()
        private val records = mutableListOf<String>()
        private val deletions = mutableListOf<String>()
        private var bytes = ENVELOPE

        /** False when the entry does not fit even an empty request. */
        fun add(
            json: String,
            deletion: Boolean,
        ): Boolean {
            // One more byte for the separating comma.
            val size = json.toByteArray(Charsets.UTF_8).size + 1
            if (ENVELOPE + size > maxBytes) return false
            if (records.size + deletions.size >= maxEntries || bytes + size > maxBytes) flush()
            (if (deletion) deletions else records).add(json)
            bytes += size
            return true
        }

        fun finish(): List<HealthRequest> {
            flush()
            return done
        }

        private fun flush() {
            if (records.isEmpty() && deletions.isEmpty()) return
            val json = records.joinToString(",", HEAD, MIDDLE) + deletions.joinToString(",", postfix = TAIL)
            done += HealthRequest(json, records.size, deletions.size)
            records.clear()
            deletions.clear()
            bytes = ENVELOPE
        }
    }
}
