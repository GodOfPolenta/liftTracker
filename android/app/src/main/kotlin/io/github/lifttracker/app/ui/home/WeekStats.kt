// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.home

import io.github.lifttracker.app.db.WorkoutSummary
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters

data class WeekStats(
    val workouts: Int,
    val sets: Int,
    val exercises: Int,
)

private const val DAYS_PER_WEEK = 7L

/** Start of the ISO week (Monday 00:00) that contains [now], in [zone], as epoch milliseconds. */
fun weekStartMs(
    now: Instant,
    zone: ZoneId,
): Long =
    now
        .atZone(zone)
        .toLocalDate()
        .with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
        .atStartOfDay(zone)
        .toInstant()
        .toEpochMilli()

/** Totals of the workouts started in the current ISO week (Monday start) of [zone]. */
fun weekStats(
    history: List<WorkoutSummary>,
    now: Instant,
    zone: ZoneId,
): WeekStats {
    val start = Instant.ofEpochMilli(weekStartMs(now, zone)).atZone(zone).toLocalDate()
    val endMs =
        start
            .plusDays(DAYS_PER_WEEK)
            .atStartOfDay(zone)
            .toInstant()
            .toEpochMilli()
    val thisWeek = history.filter { it.startedAt >= weekStartMs(now, zone) && it.startedAt < endMs }
    return WeekStats(
        workouts = thisWeek.size,
        sets = thisWeek.sumOf { it.setCount },
        exercises = thisWeek.sumOf { it.exerciseCount },
    )
}

/** Whole calendar days from the day of [startedAtMs] to the day of [now] in [zone] (0 = today). */
fun daysAgo(
    startedAtMs: Long,
    now: Instant,
    zone: ZoneId,
): Long {
    val day: LocalDate = Instant.ofEpochMilli(startedAtMs).atZone(zone).toLocalDate()
    return ChronoUnit.DAYS.between(day, now.atZone(zone).toLocalDate())
}
