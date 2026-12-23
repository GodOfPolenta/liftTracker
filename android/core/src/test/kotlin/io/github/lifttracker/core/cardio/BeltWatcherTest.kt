// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.cardio

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class BeltWatcherTest {
    private val watcher = BeltWatcher()

    private fun at(
        second: Int,
        speed: Double?,
        recording: Boolean = false,
        blocked: Boolean = false,
    ) = watcher.update(second * 1000L, speed, recording, blocked)

    @Test
    fun `starts after three seconds of movement`() {
        assertNull(at(0, 1.0))
        assertNull(at(2, 1.0))
        assertEquals(BeltEvent.Start(0), at(3, 0.1))
    }

    @Test
    fun `a stop or an unknown speed starts the three seconds again`() {
        at(0, 1.0)
        at(2, 0.05)
        assertNull(at(3, 1.0))
        at(5, null)
        assertNull(at(6, 1.0))
        assertNull(at(8, 1.0))
        assertEquals(BeltEvent.Start(6_000), at(9, 1.0))
    }

    @Test
    fun `does not start while a session waits to be saved`() {
        for (second in 0..10) assertNull(at(second, 1.0, blocked = true))
    }

    @Test
    fun `ends after 180 seconds still, at the last movement`() {
        watcher.sessionStarted(0)
        at(10, 1.0, recording = true)
        assertNull(at(11, 0.0, recording = true))
        assertNull(at(190, 0.0, recording = true))
        assertEquals(BeltEvent.End(10_000), at(191, 0.0, recording = true))
    }

    @Test
    fun `a shorter stop stays inside the session`() {
        watcher.sessionStarted(0)
        at(1, 0.0, recording = true)
        at(100, 1.0, recording = true)
        assertNull(at(101, 0.0, recording = true))
        assertNull(at(200, 0.0, recording = true))
    }

    @Test
    fun `an unknown speed does not count as still`() {
        watcher.sessionStarted(0)
        at(1, 0.0, recording = true)
        at(100, null, recording = true)
        assertNull(at(200, 0.0, recording = true))
    }

    @Test
    fun `a session by hand on a belt that never moved is not ended`() {
        watcher.sessionStarted(null)
        at(0, 0.0, recording = true)
        assertNull(at(1_000, 0.0, recording = true))
    }

    @Test
    fun `not again until the belt has been still once`() {
        watcher.sessionStarted(0)
        watcher.sessionClosed()
        for (second in 0..10) assertNull(at(second, 1.0))
        at(11, 0.0)
        at(12, 1.0)
        assertEquals(BeltEvent.Start(12_000), at(15, 1.0))
    }

    @Test
    fun `a new connection counts as still`() {
        watcher.sessionClosed()
        watcher.newConnection()
        at(0, 1.0)
        assertEquals(BeltEvent.Start(0), at(3, 1.0))
    }
}
