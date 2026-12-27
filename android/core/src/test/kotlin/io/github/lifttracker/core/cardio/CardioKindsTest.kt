// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.cardio

import io.github.lifttracker.core.ftms.MachineKind
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Instant

class CardioKindsTest {
    private val at = Instant.parse("2026-12-22T10:00:00Z")

    private fun recorded(kind: MachineKind): CardioRecorder {
        val recorder = CardioRecorder(kind)
        recorder.add(MachineReading(0, speedMps = 5.0, cadencePerMin = 0.0, powerW = 0))
        recorder.add(MachineReading(5000, speedMps = 5.0, cadencePerMin = 80.0, powerW = 100))
        recorder.add(MachineReading(10_000, speedMps = 5.0, cadencePerMin = 90.0, powerW = 200))
        return recorder
    }

    private fun document(
        kind: MachineKind,
        recorder: CardioRecorder,
    ) = CardioJson.encode(
        CardioSession(
            "id",
            "Name",
            at,
            at.plusSeconds(15),
            "UTC",
            null,
            recorder.summary(15),
            recorder.samples(),
            at,
            kind = kind,
        ),
    )

    private fun parts(json: String): Pair<JsonObject, JsonObject> {
        val doc = Json.parseToJsonElement(json).jsonObject
        return doc.getValue("summary").jsonObject to doc.getValue("samples").jsonObject
    }

    @Test
    fun `a bike session has cadence and power, and no column without values`() {
        val json = document(MachineKind.BIKE, recorded(MachineKind.BIKE))
        val (summary, samples) = parts(json)

        assertEquals("85.0", summary.getValue("avg_cadence_per_min").jsonPrimitive.content)
        assertEquals("100.0", summary.getValue("avg_power_w").jsonPrimitive.content)
        assertEquals("200.0", summary.getValue("max_power_w").jsonPrimitive.content)
        assertEquals(true, "cadence_per_min" in samples && "power_w" in samples)
        assertEquals(false, "resistance" in samples)
        val header = CardioJson.header(json)
        assertEquals(MachineKind.BIKE, header.kind)
        assertEquals(85.0, header.summary.avgCadencePerMin)
        assertEquals(200.0, header.summary.maxPowerW)
    }

    @Test
    fun `a treadmill document does not change, whatever the machine reports`() {
        val json = document(MachineKind.TREADMILL, recorded(MachineKind.TREADMILL))

        assertEquals(
            "{\"schema\":\"lifttracker.cardio/1\",\"id\":\"id\",\"kind\":\"treadmill\",\"name\":\"Name\"," +
                "\"started_at\":\"2026-12-22T10:00:00Z\",\"ended_at\":\"2026-12-22T10:00:15Z\",\"time_zone\":\"UTC\"," +
                "\"machine\":null,\"hr_source\":null,\"summary\":{\"duration_s\":15,\"distance_m\":50.0," +
                "\"avg_speed_mps\":5.0,\"max_speed_mps\":5.0,\"avg_incline_percent\":null,\"elevation_gain_m\":null," +
                "\"avg_hr_bpm\":null,\"max_hr_bpm\":null,\"energy_kcal\":null},\"samples\":{\"t_s\":[0,5,10]," +
                "\"speed_mps\":[5.0,5.0,5.0],\"incline_percent\":[null,null,null],\"distance_m\":[null,null,null]," +
                "\"hr_bpm\":[null,null,null]},\"notes\":null,\"updated_at\":\"2026-12-22T10:00:00Z\"}",
            json,
        )
    }

    @Test
    fun `an unknown kind reads as treadmill and a cut session keeps its kind`() {
        val json = document(MachineKind.ROWER, recorded(MachineKind.ROWER))
        assertEquals(MachineKind.TREADMILL, CardioJson.header(json.replace("\"rower\"", "\"sled\"")).kind)
        val cut = recorded(MachineKind.ROWER).upTo(5000)
        assertEquals(listOf(0.0, 100.0), cut.samples().map { it.powerW })
        assertNull(cut.summary(5).energyKcal)
    }
}
