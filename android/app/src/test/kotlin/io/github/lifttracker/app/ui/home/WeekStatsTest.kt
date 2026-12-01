// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.home

import io.github.lifttracker.app.db.WorkoutSummary
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

class WeekStatsTest {
    private val zone = ZoneId.of("Europe/Rome")

    private fun at(
        y: Int,
        m: Int,
        d: Int,
        h: Int = 12,
        min: Int = 0,
    ): Instant = LocalDateTime.of(y, m, d, h, min).atZone(zone).toInstant()

    private fun workout(
        started: Instant,
        exercises: Int,
        sets: Int,
    ) = WorkoutSummary(
        id = started.toString(),
        name = "w",
        startedAt = started.toEpochMilli(),
        updatedAt = started.toEpochMilli(),
        exerciseCount = exercises,
        setCount = sets,
        recordingCount = 0,
    )

    // 2026-12-02 is a Wednesday: the week runs Monday 2026-11-30 to Sunday 2026-12-06.
    private val now = at(2026, 12, 2)

    @Test
    fun `sums workouts of the current week only`() {
        val history =
            listOf(
                workout(at(2026, 11, 30, 0, 0), 3, 9), // Monday 00:00 is inside
                workout(at(2026, 12, 1), 2, 6),
                workout(at(2026, 11, 29, 23, 59), 5, 20), // Sunday before: outside
                workout(at(2026, 12, 7, 0, 0), 1, 3), // next Monday: outside
            )
        assertEquals(WeekStats(workouts = 2, sets = 15, exercises = 5), weekStats(history, now, zone))
    }

    @Test
    fun `empty history gives zeros`() {
        assertEquals(WeekStats(0, 0, 0), weekStats(emptyList(), now, zone))
    }

    @Test
    fun `week start is Monday even when today is Sunday`() {
        val sunday = at(2026, 12, 6, 23, 30)
        val start = Instant.ofEpochMilli(weekStartMs(sunday, zone)).atZone(zone)
        assertEquals(LocalDateTime.of(2026, 11, 30, 0, 0), start.toLocalDateTime())
    }

    @Test
    fun `uses the given time zone for the week boundary`() {
        // Sunday 23:30 in Rome is still Sunday there, but already Monday in Tokyo.
        val moment = at(2026, 12, 6, 23, 30)
        val history = listOf(workout(moment, 1, 1))
        val tokyo = ZoneId.of("Asia/Tokyo")
        assertEquals(1, weekStats(history, moment, tokyo).workouts)
        assertEquals(1, weekStats(history, moment, zone).workouts)
        assertEquals(0, weekStats(history, at(2026, 12, 14), tokyo).workouts)
    }

    @Test
    fun `days ago counts calendar days`() {
        assertEquals(0L, daysAgo(at(2026, 12, 2, 0, 5).toEpochMilli(), at(2026, 12, 2, 23, 0), zone))
        assertEquals(1L, daysAgo(at(2026, 12, 1, 23, 59).toEpochMilli(), at(2026, 12, 2, 0, 1), zone))
        assertEquals(5L, daysAgo(at(2026, 11, 27).toEpochMilli(), now, zone))
    }
}
