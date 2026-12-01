// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.history

import io.github.lifttracker.app.db.WorkoutSummary
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneId

class HistoryGroupingTest {
    private val zone = ZoneId.of("Europe/Rome")

    private fun workout(
        id: String,
        y: Int,
        m: Int,
        d: Int,
    ): WorkoutSummary {
        val ms =
            LocalDateTime
                .of(y, m, d, 10, 0)
                .atZone(zone)
                .toInstant()
                .toEpochMilli()
        return WorkoutSummary(id, id, ms, ms, 1, 1, 0)
    }

    @Test
    fun `groups by month newest first`() {
        val groups =
            groupByMonth(
                listOf(workout("a", 2026, 11, 3), workout("b", 2026, 12, 1), workout("c", 2026, 11, 20)),
                zone,
            )
        assertEquals(listOf(YearMonth.of(2026, 12), YearMonth.of(2026, 11)), groups.map { it.month })
        assertEquals(listOf("c", "a"), groups[1].workouts.map { it.id })
    }

    @Test
    fun `empty history gives no groups`() {
        assertEquals(emptyList<MonthGroup>(), groupByMonth(emptyList(), zone))
    }
}
