// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.health

import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ElevationGainedRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.HeightRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.SpeedRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.Vo2MaxRecord
import androidx.health.connect.client.records.WeightRecord
import io.github.lifttracker.core.health.HealthType
import kotlin.reflect.KClass

/**
 * The types the app reads, with their Health Connect record class; the manifest declares the matching read
 * permissions. [HealthType] has more: the server may still hold records of types that no screen uses.
 */
private val recordClasses: Map<HealthType, KClass<out Record>> =
    mapOf(
        HealthType.BODY_MASS to WeightRecord::class,
        HealthType.BODY_FAT to BodyFatRecord::class,
        HealthType.HEIGHT to HeightRecord::class,
        HealthType.HEART_RATE to HeartRateRecord::class,
        HealthType.RESTING_HEART_RATE to RestingHeartRateRecord::class,
        HealthType.HRV_RMSSD to HeartRateVariabilityRmssdRecord::class,
        HealthType.VO2_MAX to Vo2MaxRecord::class,
        HealthType.STEPS to StepsRecord::class,
        HealthType.SLEEP to SleepSessionRecord::class,
        HealthType.EXERCISE to ExerciseSessionRecord::class,
    )

val readTypes: Set<HealthType> get() = recordClasses.keys

/** Only for [readTypes]. */
val HealthType.recordClass: KClass<out Record> get() = recordClasses.getValue(this)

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
    get() = (readTypes.map { it.readPermission } + SessionMetric.entries.map { it.readPermission }).toSet()

/** What to aggregate over an activity, given what may be read. */
fun sessionAggregates(
    types: Set<HealthType>,
    metrics: Set<SessionMetric>,
): Set<AggregateMetric<*>> =
    buildSet {
        if (HealthType.STEPS in types) add(StepsRecord.COUNT_TOTAL)
        if (SessionMetric.DISTANCE in metrics) add(DistanceRecord.DISTANCE_TOTAL)
        if (SessionMetric.ELEVATION_GAINED in metrics) add(ElevationGainedRecord.ELEVATION_GAINED_TOTAL)
        if (SessionMetric.MAX_SPEED in metrics) add(SpeedRecord.SPEED_MAX)
    }
