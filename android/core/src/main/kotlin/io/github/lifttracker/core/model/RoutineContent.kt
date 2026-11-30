// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Content of a routine revision, stored as JSON (docs/data-model.md, "Routine content"). */
@Serializable
data class RoutineContent(
    val notes: String = "",
    val exercises: List<RoutineExercise> = emptyList(),
) {
    fun toJson(): String = json.encodeToString(serializer(), this)

    companion object {
        val json =
            Json {
                ignoreUnknownKeys = true
                explicitNulls = false
                encodeDefaults = true
            }

        fun fromJson(text: String): RoutineContent = json.decodeFromString(serializer(), text)
    }
}

@Serializable
data class RoutineExercise(
    /** Stable across revisions, so diffs can match exercises after reordering. */
    val key: String,
    @SerialName("exercise_id") val exerciseId: String,
    @SerialName("superset_group") val supersetGroup: Int? = null,
    @SerialName("rest_s") val restS: Int? = null,
    val notes: String = "",
    @SerialName("rotation_group") val rotationGroup: String? = null,
    @SerialName("progression_rule_id") val progressionRuleId: String? = null,
    val sets: List<PlannedSet> = emptyList(),
)

@Serializable
data class PlannedSet(
    @SerialName("set_type") val setType: String = SetType.NORMAL.key,
    @SerialName("reps_min") val repsMin: Int? = null,
    @SerialName("reps_max") val repsMax: Int? = null,
    @SerialName("load_kg") val loadKg: Double? = null,
    @SerialName("load_mode") val loadMode: String? = null,
    val rir: Int? = null,
    val rpe: Double? = null,
    @SerialName("duration_s") val durationS: Double? = null,
    @SerialName("distance_m") val distanceM: Double? = null,
    @SerialName("rest_s") val restS: Int? = null,
)
