// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonArray
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

// Heart rate of `docs/watch-protocol.md`: samples, their buffer on the watch and the live value.

/** The mean heart rate of one window; [time] is its start, Unix time in seconds. */
data class HeartSample(
    val time: Long,
    val bpm: Double,
)

/**
 * Averages readings into windows of 5 s aligned to Unix time. The samples it returns have strictly increasing
 * times, after [lastTime] too: what is read in a window not later than the last one, after the clock was set
 * back, is left out.
 */
class HeartSampler(
    lastTime: Long = 0,
) {
    private var lastTime = lastTime
    private var window = 0L
    private var sum = 0.0
    private var count = 0

    /** A valid reading; returns the sample of the window it closes, if any. */
    fun add(
        atMs: Long,
        bpm: Double,
    ): HeartSample? {
        if (!(bpm > 0 && bpm.isFinite())) return null
        val start = windowOf(atMs)
        val closed = if (start != window) finish() else null
        window = start
        sum += bpm
        count++
        return closed
    }

    /** The sample of the open window once it is over at [nowMs]. */
    fun flush(nowMs: Long): HeartSample? = if (windowOf(nowMs) != window) finish() else null

    /** Closes the open window now, for the end of a workout. */
    fun finish(): HeartSample? {
        if (count == 0) return null
        val sample = HeartSample(window, Math.round(sum / count * TENTHS) / TENTHS)
        sum = 0.0
        count = 0
        if (sample.time <= lastTime) return null
        lastTime = sample.time
        return sample
    }

    private fun windowOf(ms: Long) = Math.floorDiv(ms, WINDOW_MS) * WINDOW_S

    companion object {
        const val WINDOW_S = 5L
        const val WINDOW_MS = WINDOW_S * 1_000L
        private const val TENTHS = 10.0
    }
}

/**
 * How long ago a sensor event was measured, both times since boot. The system may hold readings back while the
 * screen is off and deliver them together. An age that cannot be true, from another clock, counts as 0.
 */
fun readingAgeMs(
    eventNs: Long,
    nowNs: Long,
): Long = ((nowNs - eventNs) / NANOS_PER_MS).takeIf { it in 0..MAX_AGE_MS } ?: 0

private const val NANOS_PER_MS = 1_000_000L
private const val MAX_AGE_MS = 10 * 60 * 1_000L

data class HeartEntry(
    val workout: String,
    val sample: HeartSample,
)

/**
 * The samples not yet acknowledged, oldest first, and the time of the newest one ever taken. Stored as one line
 * per sample, so a new one is only appended ([line]); [serialise] writes the whole of it again.
 */
data class HeartBuffer(
    val lastTime: Long = 0,
    val entries: List<HeartEntry> = emptyList(),
) {
    /** Ignores a sample not later than [lastTime]; beyond 12 hours of samples the oldest go. */
    fun add(
        workout: String,
        sample: HeartSample,
    ): HeartBuffer =
        if (sample.time <= lastTime) {
            this
        } else {
            HeartBuffer(sample.time, (entries + HeartEntry(workout, sample)).takeLast(MAX_SAMPLES))
        }

    /** Drops the samples up to [time], as `heart_acks` says; null keeps everything. */
    fun acknowledge(time: Long?): HeartBuffer =
        if (time == null) {
            this
        } else {
            HeartBuffer(maxOf(lastTime, time), entries.filter { it.sample.time > time })
        }

    /**
     * The next message: the oldest samples, of one workout only, so that acknowledging its last one drops
     * nothing unsent. Null when there is nothing to send.
     */
    fun message(watch: String): String? {
        val workout = entries.firstOrNull()?.workout ?: return null
        val batch = entries.asSequence().takeWhile { it.workout == workout }.take(MAX_PER_MESSAGE)
        return buildJsonObject {
            put("schema", WatchProtocol.HEART_SCHEMA)
            put("watch", watch)
            put("workout", workout)
            putJsonArray("samples") {
                batch.forEach {
                    addJsonArray {
                        add(it.sample.time)
                        add(plainNumber(it.sample.bpm))
                    }
                }
            }
        }.toString()
    }

    /** Everything, for storage. */
    fun serialise(): String =
        buildString {
            append('[').append(lastTime).append("]\n")
            entries.forEach { append(line(it)) }
        }

    companion object {
        const val MAX_SAMPLES = (12 * 60 * 60 / HeartSampler.WINDOW_S).toInt()
        const val MAX_PER_MESSAGE = 720

        /** The stored line of one sample, with its end of line. */
        fun line(entry: HeartEntry): String =
            buildJsonArray {
                add(entry.sample.time)
                add(plainNumber(entry.sample.bpm))
                add(entry.workout)
            }.toString() + "\n"

        /** Reads what [serialise] and [line] wrote; a broken line, as after a kill while writing, is skipped. */
        fun parse(text: String): HeartBuffer {
            var lastTime = 0L
            val entries = ArrayList<HeartEntry>()
            text.lineSequence().forEach { line ->
                val fields = runCatching { Json.parseToJsonElement(line).array() }.getOrNull() ?: return@forEach
                val time = (fields.getOrNull(0) as? JsonPrimitive)?.longOrNull ?: return@forEach
                if (fields.size == 1) {
                    lastTime = maxOf(lastTime, time)
                    return@forEach
                }
                val bpm = (fields.getOrNull(1) as? JsonPrimitive)?.content?.toDoubleOrNull()
                val workout = (fields.getOrNull(2) as? JsonPrimitive)?.takeIf { it.isString }?.content
                val newer = entries.isEmpty() || time > entries.last().sample.time
                if (bpm != null && workout != null && newer) entries.add(HeartEntry(workout, HeartSample(time, bpm)))
            }
            val newest = entries.lastOrNull()?.sample?.time ?: 0
            return HeartBuffer(maxOf(lastTime, newest), entries.takeLast(MAX_SAMPLES))
        }
    }
}

/** The live value: the latest reading, for the phone; never stored or repeated. */
data class LiveReading(
    val bpm: Int,
    val atMs: Long,
)

object WatchLive {
    fun message(
        watch: String,
        reading: LiveReading,
    ): String =
        buildJsonObject {
            put("schema", WatchProtocol.LIVE_SCHEMA)
            put("watch", watch)
            put("bpm", reading.bpm)
            put("at_ms", reading.atMs)
        }.toString()

    /** Null for any other message. */
    fun parse(json: String): LiveReading? =
        try {
            val root = Json.parseToJsonElement(json).obj()
            val bpm = root.number("bpm")
            val atMs = (root.value("at_ms") as? JsonPrimitive)?.longOrNull
            if (root.text("schema") == WatchProtocol.LIVE_SCHEMA && bpm != null && atMs != null) {
                LiveReading(Math.round(bpm).toInt(), atMs)
            } else {
                null
            }
        } catch (_: IllegalArgumentException) {
            null
        }
}
