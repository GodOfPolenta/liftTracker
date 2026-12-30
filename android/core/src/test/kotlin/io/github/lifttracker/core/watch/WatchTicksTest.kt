// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

private const val NOW = 1_797_955_100_000L

class WatchTicksTest {
    private val ticks = WatchTicks()

    private fun message(vararg events: EventQueue.() -> EventQueue) =
        events.fold(EventQueue()) { queue, add -> queue.add() }.message("watch")

    private fun done(agoMs: Long): EventQueue.() -> EventQueue = { done("w", "s", 20.0, 10, NOW - agoMs) }

    private val undo: EventQueue.() -> EventQueue = { undo("w", "s", NOW) }

    @Test
    fun `events are read in order and only once`() {
        val both = message(done(2_000), undo)
        assertEquals(
            listOf(WatchTick("w", "s", true, 2_000), WatchTick("w", "s", false, 0)),
            ticks.read(both, NOW),
        )
        assertEquals(emptyList<WatchTick>(), ticks.read(both, NOW + 1_000))
        assertEquals(emptyList<WatchTick>(), ticks.read(message(done(2_000)), NOW))
    }

    @Test
    fun `a done counts only when recent, with some skew of the clocks`() {
        assertEquals(1, ticks.read(message(done(30_000)), NOW).size)
        assertEquals(0, ticks.read(message(done(30_001)), NOW).size)
        assertEquals(listOf(WatchTick("w", "s", true, 0)), ticks.read(message(done(-30_000)), NOW))
        assertEquals(0, ticks.read(message(done(-30_001)), NOW).size)
    }

    @Test
    fun `a start ticks nothing and the rest of its message is read`() {
        val start: EventQueue.() -> EventQueue = { start("w", "s", NOW + 5_000) }
        val timed: EventQueue.() -> EventQueue = { done("w", "s", null, null, NOW - 1_000, durationS = 30) }
        assertEquals(
            listOf(WatchTick("w", "s", true, 1_000), WatchTick("w", "s", false, 0)),
            ticks.read(message(start, timed, undo), NOW),
        )
        // The same done written without its duration is the same one.
        assertEquals(emptyList<WatchTick>(), ticks.read(message(start, done(1_000)), NOW))
    }

    @Test
    fun `a begin and an end are no tick and no untick`() {
        val begin: EventQueue.() -> EventQueue = { begin("w", "a", listOf("s"), NOW) }
        val end: EventQueue.() -> EventQueue = { end("w", NOW) }
        assertEquals(
            listOf(WatchTick("w", "s", true, 1_000)),
            ticks.read(message(begin, done(1_000), end), NOW),
        )
    }

    @Test
    fun `a malformed message gives nothing and is read whole or not at all`() {
        val good = message(done(1_000))
        val broken = good.replace("]}", ",{\"seq\":2}]}")
        assertEquals(emptyList<WatchTick>(), ticks.read(broken, NOW))
        assertEquals(emptyList<WatchTick>(), ticks.read("not json", NOW))
        assertEquals(emptyList<WatchTick>(), ticks.read("[1]", NOW))
        assertEquals(1, ticks.read(good, NOW).size)
    }
}
