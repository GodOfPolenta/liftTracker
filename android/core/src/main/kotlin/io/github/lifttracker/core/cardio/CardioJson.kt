// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.cardio

import io.github.lifttracker.core.ftms.MachineKind
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArrayBuilder
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import java.time.Instant

/** What a list of sessions shows, read back from the stored document. */
data class CardioHeader(
    val id: String,
    val name: String,
    val startedAt: Instant,
    val summary: CardioSummary,
    val endedAt: Instant,
    val kind: MachineKind = MachineKind.TREADMILL,
)

/** The document of docs/data-model.md, "Cardio session", as sent with `PUT /api/v1/cardio/{id}`. */
object CardioJson {
    const val SCHEMA = "lifttracker.cardio/1"

    fun encode(session: CardioSession): String =
        buildJsonObject {
            put("schema", SCHEMA)
            put("id", session.id)
            put("kind", session.kind.wire)
            put("name", session.name)
            put("started_at", session.startedAt.toString())
            put("ended_at", session.endedAt.toString())
            put("time_zone", session.timeZone)
            put("machine", session.machine)
            put("hr_source", session.hrSource?.wire)
            session.hrTarget?.let { target ->
                putJsonObject("hr_target") {
                    put("low_bpm", target.lowBpm)
                    put("high_bpm", target.highBpm)
                    put("max_incline_percent", target.maxInclinePercent)
                }
            }
            // Older servers refuse what they do not know: a treadmill document has none of the new fields.
            val others = session.kind != MachineKind.TREADMILL
            putJsonObject("summary") {
                summary(session.summary)
                if (others) effortSummary(session.summary)
            }
            putJsonObject("samples") {
                samples(session.samples)
                if (others) effortSamples(session.samples)
            }
            put("notes", JsonNull)
            put("updated_at", session.updatedAt.toString())
        }.toString()

    /** Throws [IllegalArgumentException] or a date parsing error when [json] is not such a document. */
    fun header(json: String): CardioHeader {
        val doc = Json.parseToJsonElement(json).jsonObject
        val summary = requireNotNull(doc["summary"]).jsonObject
        return CardioHeader(
            id = requireNotNull(doc.text("id")),
            name = doc.text("name").orEmpty(),
            startedAt = Instant.parse(requireNotNull(doc.text("started_at"))),
            endedAt = Instant.parse(requireNotNull(doc.text("ended_at"))),
            kind = doc.text("kind")?.let(MachineKind::of) ?: MachineKind.TREADMILL,
            summary =
                CardioSummary(
                    durationS = summary.number("duration_s")?.toLong() ?: 0,
                    distanceM = summary.number("distance_m"),
                    avgSpeedMps = summary.number("avg_speed_mps"),
                    maxSpeedMps = summary.number("max_speed_mps"),
                    avgInclinePercent = summary.number("avg_incline_percent"),
                    elevationGainM = summary.number("elevation_gain_m"),
                    avgHrBpm = summary.number("avg_hr_bpm"),
                    maxHrBpm = summary.number("max_hr_bpm"),
                    energyKcal = summary.number("energy_kcal")?.toInt(),
                    avgCadencePerMin = summary.number("avg_cadence_per_min"),
                    avgPowerW = summary.number("avg_power_w"),
                    maxPowerW = summary.number("max_power_w"),
                ),
        )
    }

    private fun JsonObject.text(key: String) = this[key]?.jsonPrimitive?.contentOrNull

    private fun JsonObject.number(key: String) = this[key]?.jsonPrimitive?.doubleOrNull

    private fun JsonObjectBuilder.summary(s: CardioSummary) {
        put("duration_s", s.durationS)
        put("distance_m", s.distanceM)
        put("avg_speed_mps", s.avgSpeedMps)
        put("max_speed_mps", s.maxSpeedMps)
        put("avg_incline_percent", s.avgInclinePercent)
        put("elevation_gain_m", s.elevationGainM)
        put("avg_hr_bpm", s.avgHrBpm)
        put("max_hr_bpm", s.maxHrBpm)
        put("energy_kcal", s.energyKcal)
    }

    private fun JsonObjectBuilder.samples(rows: List<CardioSample>) {
        putJsonArray("t_s") { rows.forEach { add(it.tS) } }
        column("speed_mps", rows) { add(it.speedMps) }
        column("incline_percent", rows) { add(it.inclinePercent) }
        column("distance_m", rows) { add(it.distanceM) }
        column("hr_bpm", rows) { add(it.hrBpm) }
    }

    private fun JsonObjectBuilder.effortSummary(s: CardioSummary) {
        s.avgCadencePerMin?.let { put("avg_cadence_per_min", it) }
        s.avgPowerW?.let { put("avg_power_w", it) }
        s.maxPowerW?.let { put("max_power_w", it) }
    }

    /** The columns that have at least one value. */
    private fun JsonObjectBuilder.effortSamples(rows: List<CardioSample>) {
        if (rows.any { it.cadencePerMin != null }) column("cadence_per_min", rows) { add(it.cadencePerMin) }
        if (rows.any { it.powerW != null }) column("power_w", rows) { add(it.powerW) }
        if (rows.any { it.resistance != null }) column("resistance", rows) { add(it.resistance) }
    }

    private fun JsonObjectBuilder.column(
        name: String,
        rows: List<CardioSample>,
        value: JsonArrayBuilder.(CardioSample) -> Unit,
    ) {
        putJsonArray(name) { rows.forEach { value(it) } }
    }
}
