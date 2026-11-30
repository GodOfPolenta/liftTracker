// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.db

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

/*
 * Room implementation of docs/data-model.md (contract 0.1).
 *
 * - Column names follow the contract (snake_case).
 * - Enumerations are stored as their string keys (see core StoredEnum).
 * - Instants are UTC epoch milliseconds.
 * - JSON fields are stored as text.
 * - Every user-owned table has created_at / updated_at / deleted_at (soft delete).
 */

@Entity(tableName = "user")
data class UserEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "display_name") val displayName: String,
    val locale: String,
    @ColumnInfo(name = "unit_system") val unitSystem: String,
    @ColumnInfo(name = "birth_year") val birthYear: Int?,
    val sex: String?,
    @ColumnInfo(name = "height_m") val heightM: Double?,
    val goals: String?,
    val limitations: String?,
    @ColumnInfo(name = "weekly_availability") val weeklyAvailability: String?,
    @ColumnInfo(name = "external_activities") val externalActivities: String?,
    val preferences: String?,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "body_measurement",
    foreignKeys = [ForeignKey(UserEntity::class, ["id"], ["user_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("user_id", "measured_at")],
)
data class BodyMeasurementEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "user_id") val userId: String,
    @ColumnInfo(name = "measured_at") val measuredAt: Long,
    val kind: String,
    val value: Double,
    val note: String?,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "station",
    foreignKeys = [ForeignKey(UserEntity::class, ["id"], ["user_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("user_id")],
)
data class StationEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "user_id") val userId: String,
    val name: String,
    val notes: String?,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "equipment",
    foreignKeys = [
        ForeignKey(UserEntity::class, ["id"], ["user_id"], onDelete = ForeignKey.CASCADE),
        ForeignKey(StationEntity::class, ["id"], ["station_id"], onDelete = ForeignKey.SET_NULL),
    ],
    indices = [Index("user_id"), Index("station_id")],
)
data class EquipmentEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "user_id") val userId: String,
    val kind: String,
    val name: String,
    val quantity: Int,
    @ColumnInfo(name = "station_id") val stationId: String?,
    val attributes: String,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(tableName = "exercise", indices = [Index("user_id"), Index("source_ref")])
data class ExerciseEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "user_id") val userId: String?,
    val source: String,
    @ColumnInfo(name = "source_ref") val sourceRef: String?,
    @ColumnInfo(name = "name_en") val nameEn: String,
    @ColumnInfo(name = "name_it") val nameIt: String,
    /** JSON array of equipment kind keys. */
    @ColumnInfo(name = "equipment_kinds") val equipmentKinds: String,
    /** JSON array of muscle keys. */
    @ColumnInfo(name = "primary_muscles") val primaryMuscles: String,
    @ColumnInfo(name = "secondary_muscles") val secondaryMuscles: String,
    val category: String?,
    val mechanic: String?,
    val force: String?,
    @ColumnInfo(name = "tracking_type") val trackingType: String,
    val unilateral: Boolean,
    @ColumnInfo(name = "default_load_mode") val defaultLoadMode: String,
    @ColumnInfo(name = "vbt_capable") val vbtCapable: Boolean,
    @ColumnInfo(name = "instructions_en") val instructionsEn: String?,
    @ColumnInfo(name = "instructions_it") val instructionsIt: String?,
    @ColumnInfo(name = "media_ref") val mediaRef: String?,
    val archived: Boolean,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "folder",
    foreignKeys = [ForeignKey(UserEntity::class, ["id"], ["user_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("user_id")],
)
data class FolderEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "user_id") val userId: String,
    val name: String,
    val position: Int,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "routine",
    foreignKeys = [
        ForeignKey(UserEntity::class, ["id"], ["user_id"], onDelete = ForeignKey.CASCADE),
        ForeignKey(FolderEntity::class, ["id"], ["folder_id"], onDelete = ForeignKey.SET_NULL),
    ],
    indices = [Index("user_id"), Index("folder_id")],
)
data class RoutineEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "user_id") val userId: String,
    @ColumnInfo(name = "folder_id") val folderId: String?,
    val name: String,
    val position: Int,
    @ColumnInfo(name = "head_revision_id") val headRevisionId: String?,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "routine_revision",
    foreignKeys = [ForeignKey(RoutineEntity::class, ["id"], ["routine_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index(value = ["routine_id", "number"], unique = true)],
)
data class RoutineRevisionEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "routine_id") val routineId: String,
    val number: Int,
    @ColumnInfo(name = "parent_revision_id") val parentRevisionId: String?,
    val author: String,
    val comment: String?,
    /** RoutineContent JSON. */
    val content: String,
    @ColumnInfo(name = "created_at") val createdAt: Long,
)

@Entity(tableName = "routine_proposal", indices = [Index("user_id"), Index("routine_id"), Index("status")])
data class RoutineProposalEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "user_id") val userId: String,
    @ColumnInfo(name = "routine_id") val routineId: String?,
    @ColumnInfo(name = "base_revision_id") val baseRevisionId: String?,
    val content: String,
    val rationale: String?,
    val status: String,
    val validation: String?,
    val author: String,
    @ColumnInfo(name = "decided_at") val decidedAt: Long?,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "program",
    foreignKeys = [ForeignKey(UserEntity::class, ["id"], ["user_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("user_id")],
)
data class ProgramEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "user_id") val userId: String,
    val name: String,
    val goal: String?,
    @ColumnInfo(name = "start_date") val startDate: String?,
    val status: String,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "program_block",
    foreignKeys = [ForeignKey(ProgramEntity::class, ["id"], ["program_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("program_id")],
)
data class ProgramBlockEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "program_id") val programId: String,
    val position: Int,
    val name: String,
    val phase: String,
    val weeks: Int,
    val notes: String?,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "program_day",
    foreignKeys = [
        ForeignKey(ProgramBlockEntity::class, ["id"], ["block_id"], onDelete = ForeignKey.CASCADE),
        ForeignKey(RoutineEntity::class, ["id"], ["routine_id"], onDelete = ForeignKey.CASCADE),
    ],
    indices = [Index("block_id"), Index("routine_id")],
)
data class ProgramDayEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "block_id") val blockId: String,
    val week: Int?,
    val weekday: Int,
    @ColumnInfo(name = "routine_id") val routineId: String,
    val rotation: String?,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "progression_rule",
    foreignKeys = [ForeignKey(UserEntity::class, ["id"], ["user_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index(value = ["user_id", "exercise_id"])],
)
data class ProgressionRuleEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "user_id") val userId: String,
    @ColumnInfo(name = "exercise_id") val exerciseId: String,
    val kind: String,
    val params: String,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "workout",
    foreignKeys = [ForeignKey(UserEntity::class, ["id"], ["user_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("user_id", "started_at"), Index("routine_id")],
)
data class WorkoutEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "user_id") val userId: String,
    @ColumnInfo(name = "routine_id") val routineId: String?,
    @ColumnInfo(name = "routine_revision_id") val routineRevisionId: String?,
    @ColumnInfo(name = "program_day_id") val programDayId: String?,
    val name: String,
    @ColumnInfo(name = "started_at") val startedAt: Long,
    @ColumnInfo(name = "ended_at") val endedAt: Long?,
    @ColumnInfo(name = "time_zone") val timeZone: String,
    val notes: String?,
    val source: String,
    @ColumnInfo(name = "planned_duration_s") val plannedDurationS: Int?,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "workout_exercise",
    foreignKeys = [ForeignKey(WorkoutEntity::class, ["id"], ["workout_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("workout_id"), Index("exercise_id")],
)
data class WorkoutExerciseEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "workout_id") val workoutId: String,
    @ColumnInfo(name = "exercise_id") val exerciseId: String,
    val position: Int,
    @ColumnInfo(name = "planned_key") val plannedKey: String?,
    @ColumnInfo(name = "superset_group") val supersetGroup: Int?,
    val notes: String?,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "workout_set",
    foreignKeys = [
        ForeignKey(WorkoutExerciseEntity::class, ["id"], ["workout_exercise_id"], onDelete = ForeignKey.CASCADE),
    ],
    indices = [Index("workout_exercise_id")],
)
data class WorkoutSetEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "workout_exercise_id") val workoutExerciseId: String,
    val position: Int,
    @ColumnInfo(name = "set_type") val setType: String,
    @ColumnInfo(name = "load_kg") val loadKg: Double?,
    @ColumnInfo(name = "load_mode") val loadMode: String?,
    val reps: Int?,
    @ColumnInfo(name = "reps_left") val repsLeft: Int?,
    @ColumnInfo(name = "reps_right") val repsRight: Int?,
    @ColumnInfo(name = "duration_s") val durationS: Double?,
    @ColumnInfo(name = "distance_m") val distanceM: Double?,
    val rpe: Double?,
    val rir: Int?,
    val notes: String?,
    val completed: Boolean,
    @ColumnInfo(name = "started_at") val startedAt: Long?,
    @ColumnInfo(name = "ended_at") val endedAt: Long?,
    val planned: String?,
    @ColumnInfo(name = "rest_planned_s") val restPlannedS: Int?,
    val origin: String,
    @ColumnInfo(name = "sensor_config") val sensorConfig: String?,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(tableName = "device")
data class DeviceEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "hardware_id") val hardwareId: String,
    val name: String,
    @ColumnInfo(name = "default_role") val defaultRole: String?,
    @ColumnInfo(name = "firmware_version") val firmwareVersion: String,
    val calibration: String?,
    @ColumnInfo(name = "last_seen_at") val lastSeenAt: Long?,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
)

@Entity(
    tableName = "set_device",
    primaryKeys = ["set_id", "device_id"],
    foreignKeys = [
        ForeignKey(WorkoutSetEntity::class, ["id"], ["set_id"], onDelete = ForeignKey.CASCADE),
        ForeignKey(DeviceEntity::class, ["id"], ["device_id"], onDelete = ForeignKey.CASCADE),
    ],
    indices = [Index("device_id")],
)
data class SetDeviceEntity(
    @ColumnInfo(name = "set_id") val setId: String,
    @ColumnInfo(name = "device_id") val deviceId: String,
    val role: String,
)

@Entity(tableName = "recording", indices = [Index("workout_id")])
data class RecordingEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "workout_id") val workoutId: String?,
    val uri: String,
    val sha256: String,
    @ColumnInfo(name = "started_at") val startedAt: Long,
    @ColumnInfo(name = "ended_at") val endedAt: Long?,
    /** JSON array of device ids. */
    val devices: String,
    @ColumnInfo(name = "created_at") val createdAt: Long,
)

@Entity(
    tableName = "rep",
    foreignKeys = [ForeignKey(WorkoutSetEntity::class, ["id"], ["set_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("set_id"), Index("device_id"), Index("recording_id")],
)
data class RepEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "set_id") val setId: String,
    val index: Int,
    val side: String,
    @ColumnInfo(name = "device_id") val deviceId: String?,
    @ColumnInfo(name = "mean_velocity_mps") val meanVelocityMps: Double?,
    @ColumnInfo(name = "peak_velocity_mps") val peakVelocityMps: Double?,
    @ColumnInfo(name = "rom_m") val romM: Double?,
    @ColumnInfo(name = "eccentric_s") val eccentricS: Double?,
    @ColumnInfo(name = "concentric_s") val concentricS: Double?,
    @ColumnInfo(name = "pause_bottom_s") val pauseBottomS: Double?,
    @ColumnInfo(name = "pause_top_s") val pauseTopS: Double?,
    @ColumnInfo(name = "tilt_deg") val tiltDeg: Double?,
    @ColumnInfo(name = "started_at") val startedAt: Long,
    @ColumnInfo(name = "recording_id") val recordingId: String?,
    @ColumnInfo(name = "sample_start") val sampleStart: Int?,
    @ColumnInfo(name = "sample_end") val sampleEnd: Int?,
)

@Entity(
    tableName = "coach_memory",
    foreignKeys = [ForeignKey(UserEntity::class, ["id"], ["user_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("user_id")],
)
data class CoachMemoryEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "user_id") val userId: String,
    val category: String,
    val title: String,
    val body: String,
    @ColumnInfo(name = "updated_by") val updatedBy: String,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)

@Entity(
    tableName = "coach_comment",
    foreignKeys = [ForeignKey(UserEntity::class, ["id"], ["user_id"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("user_id"), Index("target_type", "target_id")],
)
data class CoachCommentEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "user_id") val userId: String,
    @ColumnInfo(name = "target_type") val targetType: String,
    @ColumnInfo(name = "target_id") val targetId: String,
    val body: String,
    val author: String,
    @ColumnInfo(name = "created_at") val createdAt: Long,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
    @ColumnInfo(name = "deleted_at") val deletedAt: Long? = null,
)
