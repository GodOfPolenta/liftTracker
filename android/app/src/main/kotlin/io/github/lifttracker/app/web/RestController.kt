// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

/** A running rest, as the page reports it (docs/app-host.md). */
data class Rest(
    val endEpochMs: Long,
    val title: String,
    val text: String,
    /** When the rest began, for the part of it that is left; before [endEpochMs]. */
    val startEpochMs: Long,
) {
    /** The part of the rest left at [nowEpochMs]: 1 when it begins, 0 at its end. */
    fun left(nowEpochMs: Long): Float {
        val total = endEpochMs - startEpochMs
        return if (total <= 0) 0f else ((endEpochMs - nowEpochMs).toFloat() / total).coerceIn(0f, 1f)
    }
}

/** What the phone does about a rest. */
interface RestSink {
    /** Shows the countdown and schedules the end signal. */
    fun show(rest: Rest)

    /** Removes every rest notification and the pending end signal. */
    fun cancel()
}

/** Turns the page's `restSince` / `restStart` / `restStop` calls into what to show. */
class RestController(
    private val sink: RestSink,
    private val now: () -> Long,
) {
    /** What `restSince` said, for the next [start] only. */
    private var since: Double? = null

    fun since(startEpochMs: Double) {
        since = startEpochMs
    }

    /** Replaces the previous rest. A rest that has already ended is not shown and gives no signal. */
    fun start(
        endEpochMs: Double,
        title: String,
        text: String,
    ) {
        val told = since
        since = null
        sink.cancel()
        if (!endEpochMs.isFinite()) return
        val end = endEpochMs.toLong()
        val present = now()
        if (end > present) sink.show(Rest(end, title, text, begin(told, end, present)))
    }

    fun stop() {
        since = null
        sink.cancel()
    }

    /** A missing or impossible start, and one in the future, mean that the rest begins now. */
    private fun begin(
        told: Double?,
        end: Long,
        present: Long,
    ): Long {
        if (told == null || !told.isFinite() || told >= end) return present
        return minOf(told.toLong(), present)
    }
}
