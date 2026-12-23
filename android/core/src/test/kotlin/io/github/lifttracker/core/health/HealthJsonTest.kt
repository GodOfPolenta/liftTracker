// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.health

import kotlinx.serialization.json.Json
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.OffsetDateTime

class HealthJsonTest {
    private val start = OffsetDateTime.parse("2026-12-20T18:02:00+01:00")
    private val end = OffsetDateTime.parse("2026-12-20T19:05:00+01:00")

    private fun assertJson(
        expected: String,
        record: HealthRecord,
    ) = assertEquals(Json.parseToJsonElement(expected), HealthJson.record(record))

    @Test
    fun `heart rate record as in the contract`() =
        assertJson(
            """{"id":"5f0c","type":"heart_rate","start_at":"2026-12-20T18:02:00+01:00",
            "end_at":"2026-12-20T19:05:00+01:00","source":"com.example.watch",
            "data":{"samples":[{"at":"2026-12-20T18:02:05+01:00","bpm":92}]}}""",
            HealthRecord(
                "5f0c",
                HealthType.HEART_RATE,
                start,
                end,
                "com.example.watch",
                HealthData.HeartRate(listOf(HeartRateSample(start.plusSeconds(5), 92))),
            ),
        )

    @Test
    fun `single values use the key of their type`() {
        val expected =
            mapOf(
                "body_mass" to "kg",
                "lean_mass" to "kg",
                "bone_mass" to "kg",
                "body_water_mass" to "kg",
                "body_fat" to "percent",
                "height" to "m",
                "resting_heart_rate" to "bpm",
                "hrv_rmssd" to "ms",
                "vo2_max" to "ml_per_kg_min",
                "steps" to "count",
                "active_energy" to "kcal",
                "total_energy" to "kcal",
            )
        assertEquals(expected, HealthType.entries.filter { it.valueKey != null }.associate { it.wire to it.valueKey })
        assertJson(
            """{"id":"a","type":"body_mass","start_at":"2026-12-20T17:02:00Z","data":{"kg":71.5}}""",
            HealthRecord(
                "a",
                HealthType.BODY_MASS,
                OffsetDateTime.parse("2026-12-20T17:02:00Z"),
                data = HealthData.Value(71.5),
            ),
        )
    }

    @Test
    fun `sleep stages`() =
        assertJson(
            """{"id":"s","type":"sleep","start_at":"2026-12-20T18:02:00+01:00","end_at":"2026-12-20T19:05:00+01:00",
            "data":{"stages":[{"stage":"out_of_bed","start_at":"2026-12-20T18:02:00+01:00",
            "end_at":"2026-12-20T19:05:00+01:00"}]}}""",
            HealthRecord(
                "s",
                HealthType.SLEEP,
                start,
                end,
                data = HealthData.Sleep(listOf(SleepStage(SleepStageType.OUT_OF_BED, start, end))),
            ),
        )

    @Test
    fun `exercise keeps unknown fields as null`() =
        assertJson(
            """{"id":"e","type":"exercise","start_at":"2026-12-20T18:02:00+01:00",
            "data":{"exercise_type":"snowboarding","title":null,"distance_m":null,"active_kcal":310.0,
            "total_kcal":null,"elevation_gain_m":null,"max_speed_mps":null,"steps":12}}""",
            HealthRecord(
                "e",
                HealthType.EXERCISE,
                start,
                data = HealthData.Exercise("snowboarding", activeKcal = 310.0, steps = 12),
            ),
        )

    @Test
    fun `exercise totals in SI units`() =
        assertJson(
            """{"id":"e","type":"exercise","start_at":"2026-12-20T18:02:00+01:00",
            "data":{"exercise_type":"snowboarding","title":null,"distance_m":8200.0,"active_kcal":null,
            "total_kcal":null,"elevation_gain_m":35.0,"max_speed_mps":16.4,"steps":null}}""",
            HealthRecord(
                "e",
                HealthType.EXERCISE,
                start,
                data =
                    HealthData.Exercise(
                        "snowboarding",
                        distanceM = 8200.0,
                        elevationGainM = 35.0,
                        maxSpeedMps = 16.4,
                    ),
            ),
        )
}
