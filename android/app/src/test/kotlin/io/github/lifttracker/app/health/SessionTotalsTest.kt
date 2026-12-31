// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.health

import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ElevationGainedRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.SpeedRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.metadata.Metadata
import io.github.lifttracker.core.health.HealthData
import io.github.lifttracker.core.health.HealthType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.Instant

class SessionTotalsTest {
    private val start = Instant.parse("2026-12-22T10:00:00Z")
    private val session =
        ExerciseSessionRecord(
            startTime = start,
            startZoneOffset = null,
            endTime = start.plusSeconds(1800),
            endZoneOffset = null,
            metadata = Metadata.manualEntry(),
            exerciseType = ExerciseSessionRecord.EXERCISE_TYPE_RUNNING,
        )

    @Test
    fun `only the permitted totals are aggregated`() {
        assertEquals(emptySet<Any>(), sessionAggregates(emptySet(), emptySet()))
        assertEquals(
            setOf(StepsRecord.COUNT_TOTAL, DistanceRecord.DISTANCE_TOTAL),
            sessionAggregates(setOf(HealthType.STEPS, HealthType.EXERCISE), setOf(SessionMetric.DISTANCE)),
        )
        assertEquals(
            setOf(ElevationGainedRecord.ELEVATION_GAINED_TOTAL),
            sessionAggregates(emptySet(), setOf(SessionMetric.ELEVATION_GAINED)),
        )
        assertEquals(
            setOf(SpeedRecord.SPEED_MAX),
            sessionAggregates(emptySet(), setOf(SessionMetric.MAX_SPEED)),
        )
    }

    @Test
    fun `energy, lean, bone and water are not asked for`() {
        val dropped = listOf("CALORIES", "LEAN", "BONE", "WATER")
        assertEquals(emptyList<String>(), requestedPermissions.filter { p -> dropped.any { it in p } })
        assertEquals(readTypes.size + SessionMetric.entries.size, requestedPermissions.size)
    }

    @Test
    fun `distance, elevation gain and maximum speed are sent in SI units`() {
        val data = exercise(SessionTotals(distanceM = 5230.5, elevationGainM = 84.0, maxSpeedMps = 16.4))
        assertEquals(5230.5, data.distanceM!!, 0.0)
        assertEquals(84.0, data.elevationGainM!!, 0.0)
        assertEquals(16.4, data.maxSpeedMps!!, 0.0)
    }

    @Test
    fun `totals without data stay empty`() {
        val data = exercise(SessionTotals())
        assertNull(data.distanceM)
        assertNull(data.elevationGainM)
        assertNull(data.maxSpeedMps)
    }

    private fun exercise(totals: SessionTotals) = session.toHealthRecord(totals)!!.data as HealthData.Exercise
}
