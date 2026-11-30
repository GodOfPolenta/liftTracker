// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.model

/*
 * Domain entities of docs/data-model.md (contract 0.1). Units are SI; timestamps are
 * UTC epoch milliseconds; ids are UUIDv7 strings. Sync bookkeeping (created, updated,
 * deleted) lives in the storage layer, not here.
 */

data class User(
    val id: String,
    val displayName: String,
    val locale: String = "it",
    val unitSystem: UnitSystem = UnitSystem.METRIC,
    val birthYear: Int? = null,
    val sex: Sex? = null,
    val heightM: Double? = null,
    val goals: String? = null,
    val limitations: String? = null,
    val weeklyAvailabilityJson: String? = null,
    val externalActivities: String? = null,
    val preferencesJson: String? = null,
)

data class BodyMeasurement(
    val id: String,
    val userId: String,
    val measuredAtMillis: Long,
    val kind: MeasurementKind,
    val value: Double,
    val note: String? = null,
)

data class Station(
    val id: String,
    val userId: String,
    val name: String,
    val notes: String? = null,
)

data class Equipment(
    val id: String,
    val userId: String,
    val kind: EquipmentKind,
    val name: String,
    val quantity: Int = 1,
    val stationId: String? = null,
    val attributesJson: String = "{}",
)

data class Exercise(
    val id: String,
    val userId: String?,
    val source: ExerciseSource,
    val sourceRef: String?,
    val nameEn: String,
    val nameIt: String,
    val equipmentKinds: List<EquipmentKind>,
    val primaryMuscles: List<String>,
    val secondaryMuscles: List<String>,
    val category: String?,
    val mechanic: String?,
    val force: String?,
    val trackingType: TrackingType,
    val unilateral: Boolean,
    val defaultLoadMode: LoadMode,
    val vbtCapable: Boolean,
    val instructionsEn: String? = null,
    val instructionsIt: String? = null,
    val mediaRef: String? = null,
    val archived: Boolean = false,
)

data class Workout(
    val id: String,
    val userId: String,
    val routineId: String?,
    val routineRevisionId: String?,
    val programDayId: String?,
    val name: String,
    val startedAtMillis: Long,
    val endedAtMillis: Long?,
    val timeZone: String,
    val notes: String? = null,
    val source: WorkoutSource = WorkoutSource.APP,
    val plannedDurationS: Int? = null,
)

data class WorkoutExercise(
    val id: String,
    val workoutId: String,
    val exerciseId: String,
    val position: Int,
    val plannedKey: String? = null,
    val supersetGroup: Int? = null,
    val notes: String? = null,
)

data class WorkoutSet(
    val id: String,
    val workoutExerciseId: String,
    val position: Int,
    val setType: SetType = SetType.NORMAL,
    val loadKg: Double? = null,
    val loadMode: LoadMode? = null,
    val reps: Int? = null,
    val repsLeft: Int? = null,
    val repsRight: Int? = null,
    val durationS: Double? = null,
    val distanceM: Double? = null,
    val rpe: Double? = null,
    val rir: Int? = null,
    val notes: String? = null,
    val completed: Boolean = false,
    val startedAtMillis: Long? = null,
    val endedAtMillis: Long? = null,
    val plannedJson: String? = null,
    val restPlannedS: Int? = null,
    val origin: SetOrigin = SetOrigin.MANUAL,
    val sensorConfig: SensorConfig? = null,
)

data class Rep(
    val id: String,
    val setId: String,
    val index: Int,
    val side: Side,
    val deviceId: String?,
    val meanVelocityMps: Double?,
    val peakVelocityMps: Double?,
    val romM: Double?,
    val eccentricS: Double?,
    val concentricS: Double?,
    val pauseBottomS: Double?,
    val pauseTopS: Double?,
    val tiltDeg: Double?,
    val startedAtMillis: Long,
    val recordingId: String?,
    val sampleStart: Int?,
    val sampleEnd: Int?,
)

data class CoachMemory(
    val id: String,
    val userId: String,
    val category: CoachMemoryCategory,
    val title: String,
    val body: String,
    val updatedBy: Author,
)
