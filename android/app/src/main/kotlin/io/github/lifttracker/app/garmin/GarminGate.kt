// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.garmin

import io.github.lifttracker.app.treadmill.KeyValues
import io.github.lifttracker.core.garmin.GarminAnswer
import io.github.lifttracker.core.garmin.GarminKey
import io.github.lifttracker.core.garmin.GarminProtocol
import io.github.lifttracker.core.garmin.GarminRead
import io.github.lifttracker.core.garmin.GarminRequest
import io.github.lifttracker.core.garmin.GarminRoutines
import io.github.lifttracker.core.garmin.GarminStatus
import io.github.lifttracker.core.watch.EventQueue

private const val KEY_ALLOWED = "key"

/** How long a question stays without a request from the watch that asks. */
private const val ASK_STALE_MS = 60_000L

/** What a watch is answered. */
class GarminReply(
    val status: GarminStatus,
    val body: String = "{}",
)

/**
 * Who may talk to the app (`docs/garmin.md`, "Allowing a watch") and what an allowed watch gets back. Use it
 * from one thread.
 */
class GarminGate(
    private val values: KeyValues,
    /** A clock that only goes forward, in ms. */
    private val elapsedMs: () -> Long,
    /** Unix time, in ms. */
    private val nowMs: () -> Long,
    /** The snapshot of the page, or null. */
    private val snapshot: () -> String?,
    /** The routines message of the page, or null. */
    private val routines: () -> String?,
    /** Takes a message of the watch. */
    private val receive: (String) -> Unit,
) {
    private class Ask(
        val key: String,
        var seenMs: Long,
    )

    private var ask: Ask? = null
    private val refused = HashMap<String, Long>()
    private var seenMs: Long? = null

    /** The routines of the page as last seen, and what they are for the watch. */
    private var routinesJson: String? = null
    private var forWatch: GarminRoutines? = null

    /** `u` as last told to the page. */
    private var told: Long? = null

    /** The code of the watch that asks to connect, or null. */
    val asking: String?
        get() = current()?.let { GarminKey.code(it.key) }

    val connected: Boolean
        get() = seenMs?.let { elapsedMs() - it < GarminProtocol.CONNECTED_MS } ?: false

    /** How long until [asking] or [connected] changes by itself; null when neither does. */
    fun msUntilChange(): Long? {
        val now = elapsedMs()
        return listOfNotNull(
            current()?.let { it.seenMs + ASK_STALE_MS - now },
            seenMs?.let { it + GarminProtocol.CONNECTED_MS - now }?.takeIf { it > 0 },
        ).minOrNull()
    }

    fun answer(request: GarminRead.Request): GarminReply {
        val key = request.key?.takeIf(GarminKey::isValid)
        if (key == null || key != values.get(KEY_ALLOWED)) {
            key?.let(::askAbout)
            return GarminReply(GarminStatus.FORBIDDEN)
        }
        val watch = GarminKey.watchId(key)
        val read =
            GarminRequest.parse(request.body, watch, nowMs()) ?: return GarminReply(GarminStatus.BAD_REQUEST)
        seenMs = elapsedMs()
        readRoutines()
        read.messages.forEach(receive)
        // Without the page nothing is known: "no workout" would take the one in progress off the watch.
        val known = snapshot() ?: return GarminReply(GarminStatus.UNAVAILABLE)
        tellInUse(watch, read)
        val body = GarminAnswer.body(known, watch, read.v, read.listReceived, read.missing, forWatch)
        return GarminReply(GarminStatus.OK, body)
    }

    /** Made again only when the page has other routines: then it is told anew which list the watch uses. */
    private fun readRoutines() {
        val json = routines()
        if (json == routinesJson) return
        routinesJson = json
        forWatch = json?.let(GarminRoutines::parse)
        told = null
    }

    /** The page hears of the list in use when it changes, with the events or by itself. */
    private fun tellInUse(
        watch: String,
        read: GarminRequest,
    ) {
        val inUse = read.routinesMadeMs ?: return
        if (!read.hasEvents && inUse != told) receive(EventQueue().message(watch, inUse))
        told = inUse
    }

    /** "Connect": the watch showing [code] replaces the one allowed before. */
    fun allow(code: String) {
        val asked = current()?.takeIf { GarminKey.code(it.key) == code } ?: return
        values.set(KEY_ALLOWED, asked.key)
        ask = null
        seenMs = null
        told = null
    }

    /** "Back": the watch showing [code] does not ask again for a while. */
    fun refuse(code: String) {
        val asked = current()?.takeIf { GarminKey.code(it.key) == code } ?: return
        refused[asked.key] = elapsedMs() + GarminProtocol.REFUSED_MS
        ask = null
    }

    /** The option was turned off. */
    fun forget() {
        values.set(KEY_ALLOWED, null)
        ask = null
        refused.clear()
        seenMs = null
        told = null
    }

    /** One question at a time: it is not replaced while its watch goes on asking. */
    private fun askAbout(key: String) {
        val now = elapsedMs()
        refused.values.removeAll { it <= now }
        if (key in refused) return
        val asked = current()
        if (asked == null) {
            ask = Ask(key, now)
        } else if (asked.key == key) {
            asked.seenMs = now
        }
    }

    private fun current(): Ask? = ask?.takeIf { elapsedMs() - it.seenMs < ASK_STALE_MS }
}
