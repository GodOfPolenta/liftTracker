// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class WatchOutboxTest {
    private val outbox = WatchOutbox()
    private val reader = WatchFrameReader()

    private fun drain(): List<String> {
        val messages = mutableListOf<String>()
        while (true) {
            val frame = outbox.frame(FRAME) ?: return messages
            outbox.sent()
            reader.accept(frame)?.let(messages::add)
        }
    }

    @Test
    fun `events first, then heart, then live, the latest of each`() {
        outbox.put(Outgoing.LIVE, "live 1")
        outbox.put(Outgoing.HEART, "heart")
        outbox.put(Outgoing.LIVE, "live 2")
        outbox.put(Outgoing.EVENTS, "events")
        assertEquals(listOf("events", "heart", "live 2"), drain())
        assertNull(outbox.frame(FRAME))
    }

    @Test
    fun `a message begun is finished before anything else`() {
        outbox.put(Outgoing.HEART, "heart 1")
        reader.accept(outbox.frame(FRAME)!!)
        outbox.sent()
        outbox.put(Outgoing.EVENTS, "events")
        outbox.put(Outgoing.HEART, "heart 2")
        assertEquals(listOf("heart 1", "events", "heart 2"), drain())
    }

    @Test
    fun `a frame not sent is offered again and clear forgets everything`() {
        outbox.put(Outgoing.EVENTS, "events")
        val frame = outbox.frame(FRAME)
        assertEquals(frame, outbox.frame(FRAME))
        outbox.clear()
        assertNull(outbox.frame(FRAME))
    }

    private companion object {
        const val FRAME = 8
    }
}
