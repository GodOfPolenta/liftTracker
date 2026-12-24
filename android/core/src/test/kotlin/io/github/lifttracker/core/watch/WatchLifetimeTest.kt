// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import io.github.lifttracker.core.watch.WatchLifetime.Decision
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class WatchLifetimeTest {
    private val idle = WatchLifetime.IDLE_LIMIT_MS
    private val old = WatchLifetime.ABANDONED_LIMIT_MS

    private fun check(
        over: Boolean,
        now: Long,
        hasWorkout: Boolean,
        screenOpen: Boolean,
        subscribed: Boolean,
    ) {
        val activity = WatchLifetime.Activity(hasWorkout, screenOpen, subscribed, 0, 0)
        val off = if (over) Decision.STOP else Decision.KEEP
        val on = if (over) Decision.WAIT else Decision.KEEP
        assertEquals(off, WatchLifetime.decide(now, activity, openWithWorkout = false))
        assertEquals(on, WatchLifetime.decide(now, activity, openWithWorkout = true))
    }

    @Test
    fun `without a workout`() {
        check(false, idle - 1, hasWorkout = false, screenOpen = false, subscribed = false)
        check(true, idle, hasWorkout = false, screenOpen = false, subscribed = true)
        check(false, idle, hasWorkout = false, screenOpen = true, subscribed = false)
    }

    @Test
    fun `with a workout`() {
        check(false, old, hasWorkout = true, screenOpen = false, subscribed = true)
        check(false, old - 1, hasWorkout = true, screenOpen = false, subscribed = false)
        check(true, old, hasWorkout = true, screenOpen = true, subscribed = false)
    }

    @Test
    fun `a start in the background`() {
        assertTrue(WatchLifetime.startsWaiting(true, hasWorkout = false, usedAtMs = old, nowMs = old))
        assertFalse(WatchLifetime.startsWaiting(true, hasWorkout = true, usedAtMs = 1, nowMs = old))
        assertTrue(WatchLifetime.startsWaiting(true, hasWorkout = true, usedAtMs = 0, nowMs = old))
        assertFalse(WatchLifetime.startsWaiting(false, hasWorkout = false, usedAtMs = 0, nowMs = old))
        assertFalse(WatchLifetime.startsWaiting(false, hasWorkout = true, usedAtMs = 0, nowMs = old))
    }
}
