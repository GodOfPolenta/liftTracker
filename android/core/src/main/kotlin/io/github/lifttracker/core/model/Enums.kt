// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.model

/**
 * Enumerations of the data model (docs/data-model.md). Each value is stored and
 * serialised by its [StoredEnum.key], a lower-case snake_case string, never by ordinal.
 */
interface StoredEnum {
    val key: String
}

inline fun <reified E> storedEnumOf(key: String): E where E : Enum<E>, E : StoredEnum =
    enumValues<E>().firstOrNull { it.key == key }
        ?: throw IllegalArgumentException("Unknown ${E::class.simpleName} key: $key")

enum class LoadMode(
    override val key: String,
) : StoredEnum {
    TOTAL("total"),
    PER_HAND("per_hand"),
    PER_SIDE("per_side"),
}

enum class SetType(
    override val key: String,
) : StoredEnum {
    WARMUP("warmup"),
    NORMAL("normal"),
    DROP("drop"),
    FAILURE("failure"),
}

enum class TrackingType(
    override val key: String,
) : StoredEnum {
    WEIGHT_REPS("weight_reps"),
    REPS_ONLY("reps_only"),
    DURATION("duration"),
    DISTANCE("distance"),
    WEIGHT_DURATION("weight_duration"),
    WEIGHT_DISTANCE("weight_distance"),
}

enum class SetOrigin(
    override val key: String,
) : StoredEnum {
    MANUAL("manual"),
    AUTO_DETECTED("auto_detected"),
    AUTO_CORRECTED("auto_corrected"),
}

enum class SensorConfig(
    override val key: String,
) : StoredEnum {
    BARBELL_CENTER("barbell_center"),
    BARBELL_ENDS("barbell_ends"),
    DUMBBELLS("dumbbells"),
    SINGLE_IMPLEMENT("single_implement"),
    WRIST("wrist"),
}

enum class SensorRole(
    override val key: String,
) : StoredEnum {
    CENTER("center"),
    LEFT("left"),
    RIGHT("right"),
    LEFT_HAND("left_hand"),
    RIGHT_HAND("right_hand"),
    IMPLEMENT("implement"),
    LEFT_WRIST("left_wrist"),
    RIGHT_WRIST("right_wrist"),
}

enum class Side(
    override val key: String,
) : StoredEnum {
    LEFT("left"),
    RIGHT("right"),
    BOTH("both"),
}

enum class Author(
    override val key: String,
) : StoredEnum {
    USER("user"),
    AI("ai"),
    IMPORT("import"),
}

enum class UnitSystem(
    override val key: String,
) : StoredEnum {
    METRIC("metric"),
    IMPERIAL("imperial"),
}

enum class Sex(
    override val key: String,
) : StoredEnum {
    FEMALE("female"),
    MALE("male"),
    OTHER("other"),
}

enum class MeasurementKind(
    override val key: String,
) : StoredEnum {
    BODY_MASS("body_mass"),
    BODY_FAT_RATIO("body_fat_ratio"),
    WAIST("waist"),
    HIPS("hips"),
    CHEST("chest"),
    ARM("arm"),
    THIGH("thigh"),
    CALF("calf"),
    NECK("neck"),
    OTHER("other"),
}

enum class EquipmentKind(
    override val key: String,
) : StoredEnum {
    BARBELL("barbell"),
    PLATE("plate"),
    DUMBBELL_HANDLE("dumbbell_handle"),
    FIXED_WEIGHT("fixed_weight"),
    ADJUSTABLE_DUMBBELL("adjustable_dumbbell"),
    CABLE_STACK("cable_stack"),
    MACHINE("machine"),
    BENCH("bench"),
    RACK("rack"),
    BAND("band"),
    CARDIO("cardio"),
    OTHER("other"),
}

enum class ExerciseSource(
    override val key: String,
) : StoredEnum {
    BUILTIN("builtin"),
    CUSTOM("custom"),
}

enum class ProposalStatus(
    override val key: String,
) : StoredEnum {
    PENDING("pending"),
    APPROVED("approved"),
    REJECTED("rejected"),
    SUPERSEDED("superseded"),
}

enum class ProgramStatus(
    override val key: String,
) : StoredEnum {
    DRAFT("draft"),
    ACTIVE("active"),
    DONE("done"),
}

enum class BlockPhase(
    override val key: String,
) : StoredEnum {
    ACCUMULATION("accumulation"),
    INTENSIFICATION("intensification"),
    REALIZATION("realization"),
    DELOAD("deload"),
    OTHER("other"),
}

enum class ProgressionKind(
    override val key: String,
) : StoredEnum {
    NONE("none"),
    DOUBLE_PROGRESSION("double_progression"),
    LINEAR("linear"),
    VELOCITY_BASED("velocity_based"),
}

enum class WorkoutSource(
    override val key: String,
) : StoredEnum {
    APP("app"),
    IMPORT_HEVY("import_hevy"),
    MCP("mcp"),
}

enum class CoachMemoryCategory(
    override val key: String,
) : StoredEnum {
    PRINCIPLE("principle"),
    DECISION("decision"),
    CONVENTION("convention"),
    OTHER("other"),
}

enum class CommentTarget(
    override val key: String,
) : StoredEnum {
    WORKOUT("workout"),
    WORKOUT_SET("workout_set"),
    ROUTINE("routine"),
}
