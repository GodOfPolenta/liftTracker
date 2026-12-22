// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

/** A running rest, as the page reports it (docs/app-host.md). */
data class Rest(
    val endEpochMs: Long,
    val title: String,
    val text: String,
)

/** What the phone does about a rest. */
interface RestSink {
    /** Shows the countdown and schedules the end signal. */
    fun show(rest: Rest)

    /** Removes every rest notification and the pending end signal. */
    fun cancel()
}

/** Turns the page's `restStart` / `restStop` calls into what to show. */
class RestController(
    private val sink: RestSink,
    private val now: () -> Long,
) {
    /** Replaces the previous rest. A rest that has already ended is not shown and gives no signal. */
    fun start(
        endEpochMs: Double,
        title: String,
        text: String,
    ) {
        sink.cancel()
        if (!endEpochMs.isFinite()) return
        val end = endEpochMs.toLong()
        if (end > now()) sink.show(Rest(end, title, text))
    }

    fun stop() = sink.cancel()
}
