// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.history

import io.github.lifttracker.app.db.WorkoutSummary
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId

data class MonthGroup(
    val month: YearMonth,
    val workouts: List<WorkoutSummary>,
)

/** Groups workouts by the month they started in [zone]; newest month first, newest workout first inside. */
fun groupByMonth(
    history: List<WorkoutSummary>,
    zone: ZoneId,
): List<MonthGroup> =
    history
        .sortedByDescending { it.startedAt }
        .groupBy { YearMonth.from(Instant.ofEpochMilli(it.startedAt).atZone(zone)) }
        .map { (month, items) -> MonthGroup(month, items) }
        .sortedByDescending { it.month }
