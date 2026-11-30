// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.ftms

/** Fitness Machine Feature value (FTMS 1.0, section 4.3): what the machine reports and accepts. */
data class MachineFeatures(
    val features: Set<MachineFeature>,
    val targetSettings: Set<TargetSetting>,
) {
    companion object {
        fun parse(value: ByteArray): MachineFeatures {
            val r = ByteReader(value)
            val features = r.u32()
            val targets = r.u32()
            return MachineFeatures(
                features = MachineFeature.entries.filterTo(mutableSetOf()) { features.hasBit(it.ordinal) },
                targetSettings = TargetSetting.entries.filterTo(mutableSetOf()) { targets.hasBit(it.ordinal) },
            )
        }

        private fun Long.hasBit(bit: Int) = (this shr bit) and 1L == 1L
    }
}

/** Fitness Machine Features, in bit order. */
enum class MachineFeature {
    AVERAGE_SPEED,
    CADENCE,
    TOTAL_DISTANCE,
    INCLINATION,
    ELEVATION_GAIN,
    PACE,
    STEP_COUNT,
    RESISTANCE_LEVEL,
    STRIDE_COUNT,
    EXPENDED_ENERGY,
    HEART_RATE_MEASUREMENT,
    METABOLIC_EQUIVALENT,
    ELAPSED_TIME,
    REMAINING_TIME,
    POWER_MEASUREMENT,
    FORCE_ON_BELT_AND_POWER_OUTPUT,
    USER_DATA_RETENTION,
}

/** Target Setting Features (what the control point accepts), in bit order. */
enum class TargetSetting {
    SPEED,
    INCLINATION,
    RESISTANCE,
    POWER,
    HEART_RATE,
    EXPENDED_ENERGY,
    STEP_NUMBER,
    STRIDE_NUMBER,
    DISTANCE,
    TRAINING_TIME,
    TIME_IN_TWO_HEART_RATE_ZONES,
    TIME_IN_THREE_HEART_RATE_ZONES,
    TIME_IN_FIVE_HEART_RATE_ZONES,
    INDOOR_BIKE_SIMULATION,
    WHEEL_CIRCUMFERENCE,
    SPIN_DOWN_CONTROL,
    CADENCE,
}

/** Supported Speed Range (section 4.13), in m/s. */
data class SpeedRange(
    val minMps: Double,
    val maxMps: Double,
    val incrementMps: Double,
) {
    companion object {
        private const val UNIT_MPS = 0.01 / 3.6

        fun parse(value: ByteArray): SpeedRange {
            val r = ByteReader(value)
            return SpeedRange(r.u16() * UNIT_MPS, r.u16() * UNIT_MPS, r.u16() * UNIT_MPS)
        }
    }
}

/** Supported Inclination Range (section 4.14), in percent. */
data class InclinationRange(
    val minPercent: Double,
    val maxPercent: Double,
    val incrementPercent: Double,
) {
    companion object {
        private const val UNIT_PERCENT = 0.1

        fun parse(value: ByteArray): InclinationRange {
            val r = ByteReader(value)
            return InclinationRange(r.s16() * UNIT_PERCENT, r.s16() * UNIT_PERCENT, r.u16() * UNIT_PERCENT)
        }
    }
}
