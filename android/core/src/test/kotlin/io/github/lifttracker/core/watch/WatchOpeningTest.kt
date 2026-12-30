// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class WatchOpeningTest {
    @Test
    fun `opens once for a new workout`() {
        assertTrue(WatchOpening.shouldOpen(true, "b", "a", screenOpen = false))
        assertTrue(WatchOpening.shouldOpen(true, "a", null, screenOpen = false))
        assertFalse(WatchOpening.shouldOpen(true, "a", "a", screenOpen = false))
    }

    @Test
    fun `does not open`() {
        assertFalse(WatchOpening.shouldOpen(true, null, "a", screenOpen = false))
        assertFalse(WatchOpening.shouldOpen(true, "b", "a", screenOpen = true))
        assertFalse(WatchOpening.shouldOpen(false, "b", "a", screenOpen = false))
    }

    @Test
    fun `the phone asks once per workout`() {
        assertTrue(WatchOpening.shouldAsk(enabled = true, workout = "b", lastAsked = null))
        assertTrue(WatchOpening.shouldAsk(enabled = true, workout = "b", lastAsked = "a"))
        assertFalse(WatchOpening.shouldAsk(enabled = true, workout = "b", lastAsked = "b"))
        assertFalse(WatchOpening.shouldAsk(enabled = true, workout = null, lastAsked = "a"))
        assertFalse(WatchOpening.shouldAsk(enabled = false, workout = "b", lastAsked = "a"))
    }
}
