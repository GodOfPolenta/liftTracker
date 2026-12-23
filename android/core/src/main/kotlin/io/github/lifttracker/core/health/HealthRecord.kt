// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.health

import java.time.OffsetDateTime

/** Record types of docs/data-model.md, "Health records". [valueKey] is set for the single-number types. */
enum class HealthType(
    val wire: String,
    val valueKey: String? = null,
) {
    BODY_MASS("body_mass", "kg"),
    LEAN_MASS("lean_mass", "kg"),
    BONE_MASS("bone_mass", "kg"),
    BODY_WATER_MASS("body_water_mass", "kg"),
    BODY_FAT("body_fat", "percent"),
    HEIGHT("height", "m"),
    HEART_RATE("heart_rate"),
    RESTING_HEART_RATE("resting_heart_rate", "bpm"),
    HRV_RMSSD("hrv_rmssd", "ms"),
    VO2_MAX("vo2_max", "ml_per_kg_min"),
    STEPS("steps", "count"),
    ACTIVE_ENERGY("active_energy", "kcal"),
    TOTAL_ENERGY("total_energy", "kcal"),
    SLEEP("sleep"),
    EXERCISE("exercise"),
}

enum class SleepStageType(
    val wire: String,
) {
    AWAKE("awake"),
    LIGHT("light"),
    DEEP("deep"),
    REM("rem"),
    SLEEPING("sleeping"),
    OUT_OF_BED("out_of_bed"),
    UNKNOWN("unknown"),
}

data class HeartRateSample(
    val at: OffsetDateTime,
    val bpm: Long,
)

data class SleepStage(
    val stage: SleepStageType,
    val startAt: OffsetDateTime,
    val endAt: OffsetDateTime,
)

/** The `data` object of a record, SI units. */
sealed interface HealthData {
    /** The one number of a type with a [HealthType.valueKey]; a [Long] for counts and bpm. */
    data class Value(
        val value: Number,
    ) : HealthData

    data class HeartRate(
        val samples: List<HeartRateSample>,
    ) : HealthData

    data class Sleep(
        val stages: List<SleepStage>,
    ) : HealthData

    data class Exercise(
        val exerciseType: String,
        val title: String? = null,
        val distanceM: Double? = null,
        val activeKcal: Double? = null,
        val totalKcal: Double? = null,
        val elevationGainM: Double? = null,
        val maxSpeedMps: Double? = null,
        val steps: Long? = null,
    ) : HealthData
}

data class HealthRecord(
    /** The record's id in the health store. */
    val id: String,
    val type: HealthType,
    val startAt: OffsetDateTime,
    val endAt: OffsetDateTime? = null,
    /** Package name of the app or device that wrote it. */
    val source: String? = null,
    val data: HealthData,
)
