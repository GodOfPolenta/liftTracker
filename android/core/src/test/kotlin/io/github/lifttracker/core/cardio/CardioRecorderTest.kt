// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.cardio

import io.github.lifttracker.core.ftms.TreadmillData
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Instant

class CardioRecorderTest {
    private val recorder = CardioRecorder()

    private fun add(
        second: Int,
        speed: Double? = null,
        incline: Double? = null,
        distance: Int? = null,
        heartRate: Int? = null,
        energy: Int? = null,
    ) = recorder.add(TreadmillReading(second * 1000L, speed, incline, distance, heartRate, energy))

    @Test
    fun `readings are averaged over five seconds and the distance is the last one`() {
        add(0, speed = 1.0, incline = 1.0, distance = 500, heartRate = 100)
        add(4, speed = 2.0, incline = 2.0, distance = 506, heartRate = 111)
        add(5, speed = 3.0, distance = 509)

        assertEquals(
            listOf(
                CardioSample(0, 1.5, 1.5, 6.0, 105.5),
                CardioSample(5, 3.0, null, 9.0, null),
            ),
            recorder.samples(),
        )
    }

    @Test
    fun `windows without readings are skipped`() {
        add(1, speed = 1.0)
        add(2)
        add(7)
        add(23, speed = 1.0)

        assertEquals(listOf(0, 20), recorder.samples().map { it.tS })
    }

    @Test
    fun `the summary uses the moving time and the machine counters`() {
        add(0, speed = 0.0, distance = 1000, heartRate = 90, energy = 10)
        add(5, speed = 2.0, distance = 1010, heartRate = 120, energy = 11)
        add(10, speed = 3.0, distance = 1025, heartRate = 150, energy = 14)

        val summary = recorder.summary(15)

        assertEquals(15L, summary.durationS)
        assertEquals(25.0, summary.distanceM)
        assertEquals(2.5, summary.avgSpeedMps)
        assertEquals(3.0, summary.maxSpeedMps)
        assertEquals(120.0, summary.avgHrBpm)
        assertEquals(150.0, summary.maxHrBpm)
        assertEquals(4, summary.energyKcal)
    }

    @Test
    fun `a machine counter that starts again keeps counting`() {
        add(0, distance = 100)
        add(5, distance = 150)
        add(10, distance = 0)
        add(15, distance = 20)

        assertEquals(70.0, recorder.summary(20).distanceM)
    }

    @Test
    fun `without a machine distance it is integrated from the speed, not across a gap`() {
        for (second in 0..10) add(second, speed = 2.0, incline = 10.0)
        add(100, speed = 2.0, incline = 10.0)

        val summary = recorder.summary(100)

        // 10 s of readings plus at most 10 s of the gap.
        assertEquals(40.0, summary.distanceM)
        assertEquals(4.0, summary.elevationGainM)
        assertEquals(listOf(null, null, null, null), recorder.samples().map { it.distanceM })
    }

    @Test
    fun `elevation counts only uphill increments`() {
        add(0, incline = 5.0, distance = 0)
        add(4, incline = 5.0, distance = 100)
        add(5, incline = -3.0, distance = 200)
        add(10, incline = 10.0, distance = 250)

        assertEquals(10.0, recorder.summary(15).elevationGainM)
    }

    @Test
    fun `not available values of the machine are ignored`() {
        val reading =
            TreadmillReading.of(
                0,
                TreadmillData(heartRateBpm = 0, totalEnergyKcal = 0xFFFF, inclinationPercent = 3276.7),
            )

        assertEquals(TreadmillReading(0), reading)
    }

    @Test
    fun `the document follows the contract, without heart rate`() {
        add(0, speed = 2.0, distance = 0)
        val json = CardioJson.encode(session(recorder))
        val doc = Json.parseToJsonElement(json).jsonObject

        assertEquals(
            setOf(
                "schema",
                "id",
                "kind",
                "name",
                "started_at",
                "ended_at",
                "time_zone",
                "machine",
                "hr_source",
                "summary",
                "samples",
                "notes",
                "updated_at",
            ),
            doc.keys,
        )
        assertEquals(JsonPrimitive("lifttracker.cardio/1"), doc["schema"])
        assertEquals(JsonPrimitive("treadmill"), doc["kind"])
        assertEquals(JsonPrimitive("2026-12-22T10:00:00Z"), doc["started_at"])
        assertEquals(JsonNull, doc["hr_source"])
        assertEquals(JsonNull, doc["notes"])
        assertEquals(JsonNull, doc.getValue("summary").jsonObject["avg_hr_bpm"])
        val samples = doc.getValue("samples").jsonObject
        assertEquals(setOf("t_s", "speed_mps", "incline_percent", "distance_m", "hr_bpm"), samples.keys)
        assertEquals(listOf(JsonNull), samples.getValue("hr_bpm").jsonArray.toList())
        assertNull(CardioJson.header(json).summary.avgHrBpm)
        assertEquals(recorder.summary(5), CardioJson.header(json).summary)
    }

    @Test
    fun `heart rate from the treadmill names its source`() {
        add(0, heartRate = 100)

        val doc = Json.parseToJsonElement(CardioJson.encode(session(recorder))).jsonObject

        assertEquals(JsonPrimitive("machine"), doc["hr_source"])
    }
}

private fun session(recorder: CardioRecorder) =
    CardioSession(
        id = "id",
        name = "Treadmill",
        startedAt = Instant.parse("2026-12-22T10:00:00Z"),
        endedAt = Instant.parse("2026-12-22T10:00:05Z"),
        timeZone = "Europe/Rome",
        machine = null,
        summary = recorder.summary(5),
        samples = recorder.samples(),
        updatedAt = Instant.parse("2026-12-22T10:00:05Z"),
    )
