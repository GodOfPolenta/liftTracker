// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.health

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter

/** JSON form of a record, as in docs/api.md, "Health data". */
object HealthJson {
    fun record(record: HealthRecord): JsonObject =
        buildJsonObject {
            put("id", record.id)
            put("type", record.type.wire)
            put("start_at", instant(record.startAt))
            record.endAt?.let { put("end_at", instant(it)) }
            record.source?.let { put("source", it) }
            putJsonObject("data") { data(record.type, record.data) }
        }

    private fun instant(at: OffsetDateTime): String = DateTimeFormatter.ISO_OFFSET_DATE_TIME.format(at)

    private fun JsonObjectBuilder.data(
        type: HealthType,
        data: HealthData,
    ) {
        when (data) {
            is HealthData.Value -> put(requireNotNull(type.valueKey), data.value)
            is HealthData.HeartRate ->
                putJsonArray("samples") {
                    data.samples.forEach {
                        addJsonObject {
                            put("at", instant(it.at))
                            put("bpm", it.bpm)
                        }
                    }
                }
            is HealthData.Sleep ->
                putJsonArray("stages") {
                    data.stages.forEach {
                        addJsonObject {
                            put("stage", it.stage.wire)
                            put("start_at", instant(it.startAt))
                            put("end_at", instant(it.endAt))
                        }
                    }
                }
            is HealthData.Exercise -> exercise(data)
        }
    }

    private fun JsonObjectBuilder.exercise(data: HealthData.Exercise) {
        put("exercise_type", data.exerciseType)
        put("title", data.title)
        put("distance_m", data.distanceM)
        put("active_kcal", data.activeKcal)
        put("total_kcal", data.totalKcal)
        put("elevation_gain_m", data.elevationGainM)
        put("max_speed_mps", data.maxSpeedMps)
        put("steps", data.steps)
    }
}
