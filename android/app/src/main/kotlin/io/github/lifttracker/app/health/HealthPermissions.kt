// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.health

import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.BodyWaterMassRecord
import androidx.health.connect.client.records.BoneMassRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ElevationGainedRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.HeightRecord
import androidx.health.connect.client.records.LeanBodyMassRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.SpeedRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.records.Vo2MaxRecord
import androidx.health.connect.client.records.WeightRecord
import io.github.lifttracker.core.health.HealthType
import kotlin.reflect.KClass

/** Health Connect record class of each type; the manifest declares the matching read permissions. */
val HealthType.recordClass: KClass<out Record>
    get() =
        when (this) {
            HealthType.BODY_MASS -> WeightRecord::class
            HealthType.LEAN_MASS -> LeanBodyMassRecord::class
            HealthType.BONE_MASS -> BoneMassRecord::class
            HealthType.BODY_WATER_MASS -> BodyWaterMassRecord::class
            HealthType.BODY_FAT -> BodyFatRecord::class
            HealthType.HEIGHT -> HeightRecord::class
            HealthType.HEART_RATE -> HeartRateRecord::class
            HealthType.RESTING_HEART_RATE -> RestingHeartRateRecord::class
            HealthType.HRV_RMSSD -> HeartRateVariabilityRmssdRecord::class
            HealthType.VO2_MAX -> Vo2MaxRecord::class
            HealthType.STEPS -> StepsRecord::class
            HealthType.ACTIVE_ENERGY -> ActiveCaloriesBurnedRecord::class
            HealthType.TOTAL_ENERGY -> TotalCaloriesBurnedRecord::class
            HealthType.SLEEP -> SleepSessionRecord::class
            HealthType.EXERCISE -> ExerciseSessionRecord::class
        }

val HealthType.readPermission: String get() = HealthPermission.getReadPermission(recordClass)

/** Records that are not uploaded by themselves, only as totals of an activity. All are optional. */
enum class SessionMetric(
    val recordClass: KClass<out Record>,
) {
    DISTANCE(DistanceRecord::class),
    ELEVATION_GAINED(ElevationGainedRecord::class),
    MAX_SPEED(SpeedRecord::class),
}

val SessionMetric.readPermission: String get() = HealthPermission.getReadPermission(recordClass)

/** Everything the app asks to read. */
val requestedPermissions: Set<String>
    get() = (HealthType.entries.map { it.readPermission } + SessionMetric.entries.map { it.readPermission }).toSet()

/** What to aggregate over an activity, given what may be read. */
fun sessionAggregates(
    types: Set<HealthType>,
    metrics: Set<SessionMetric>,
): Set<AggregateMetric<*>> =
    buildSet {
        if (HealthType.ACTIVE_ENERGY in types) add(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)
        if (HealthType.TOTAL_ENERGY in types) add(TotalCaloriesBurnedRecord.ENERGY_TOTAL)
        if (HealthType.STEPS in types) add(StepsRecord.COUNT_TOTAL)
        if (SessionMetric.DISTANCE in metrics) add(DistanceRecord.DISTANCE_TOTAL)
        if (SessionMetric.ELEVATION_GAINED in metrics) add(ElevationGainedRecord.ELEVATION_GAINED_TOTAL)
        if (SessionMetric.MAX_SPEED in metrics) add(SpeedRecord.SPEED_MAX)
    }
