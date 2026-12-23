// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

/** The kinds of message the watch sends, the most urgent first. */
enum class Outgoing { EVENTS, HEART, LIVE }

/**
 * What the watch still has to send, one message after the other (`docs/watch-protocol.md`): a message begun is
 * always finished, of each kind only the latest waits, and the more urgent kind goes first. Not thread safe.
 */
class WatchOutbox {
    private val waiting = java.util.EnumMap<Outgoing, String>(Outgoing::class.java)
    private val frames = ArrayDeque<ByteArray>()

    fun put(
        kind: Outgoing,
        message: String,
    ) {
        waiting[kind] = message
    }

    /**
     * The frame to send now, the same until [sent]; null when there is nothing. A message is cut into frames of
     * at most [maxFrame] bytes when it begins.
     */
    fun frame(maxFrame: Int): ByteArray? {
        while (frames.isEmpty() && waiting.isNotEmpty()) {
            val kind = waiting.keys.first()
            frames.addAll(WatchFrames.encode(waiting.remove(kind).orEmpty(), maxFrame))
        }
        return frames.firstOrNull()
    }

    fun sent() {
        frames.removeFirstOrNull()
    }

    fun clear() {
        waiting.clear()
        frames.clear()
    }
}
