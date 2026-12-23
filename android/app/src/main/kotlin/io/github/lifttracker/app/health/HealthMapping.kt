// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.health

import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.BodyWaterMassRecord
import androidx.health.connect.client.records.BoneMassRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.HeightRecord
import androidx.health.connect.client.records.LeanBodyMassRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.records.Vo2MaxRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.Metadata
import io.github.lifttracker.core.health.HealthData
import io.github.lifttracker.core.health.HealthRecord
import io.github.lifttracker.core.health.HealthType
import io.github.lifttracker.core.health.HeartRateSample
import io.github.lifttracker.core.health.SleepStage
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset

/** Health Connect record to the core model; null for a class that is not uploaded. */
fun Record.toHealthRecord(totals: SessionTotals = SessionTotals()): HealthRecord? =
    bodyRecord() ?: vitalRecord() ?: activityRecord(totals)

private fun Record.bodyRecord(): HealthRecord? =
    when (this) {
        is WeightRecord -> single(HealthType.BODY_MASS, metadata, time, zoneOffset, weight.inKilograms)
        is LeanBodyMassRecord -> single(HealthType.LEAN_MASS, metadata, time, zoneOffset, mass.inKilograms)
        is BoneMassRecord -> single(HealthType.BONE_MASS, metadata, time, zoneOffset, mass.inKilograms)
        is BodyWaterMassRecord -> single(HealthType.BODY_WATER_MASS, metadata, time, zoneOffset, mass.inKilograms)
        is BodyFatRecord -> single(HealthType.BODY_FAT, metadata, time, zoneOffset, percentage.value)
        is HeightRecord -> single(HealthType.HEIGHT, metadata, time, zoneOffset, height.inMeters)
        else -> null
    }

private fun Record.vitalRecord(): HealthRecord? =
    when (this) {
        is HeartRateRecord ->
            interval(
                HealthType.HEART_RATE,
                metadata,
                at(startTime, startZoneOffset),
                at(endTime, endZoneOffset),
                HealthData.HeartRate(
                    samples.map { HeartRateSample(at(it.time, startZoneOffset), it.beatsPerMinute) },
                ),
            )
        is RestingHeartRateRecord ->
            single(HealthType.RESTING_HEART_RATE, metadata, time, zoneOffset, beatsPerMinute)
        is HeartRateVariabilityRmssdRecord ->
            single(HealthType.HRV_RMSSD, metadata, time, zoneOffset, heartRateVariabilityMillis)
        is Vo2MaxRecord ->
            single(HealthType.VO2_MAX, metadata, time, zoneOffset, vo2MillilitersPerMinuteKilogram)
        is SleepSessionRecord ->
            interval(
                HealthType.SLEEP,
                metadata,
                at(startTime, startZoneOffset),
                at(endTime, endZoneOffset),
                HealthData.Sleep(
                    stages.map {
                        SleepStage(
                            sleepStageType(it.stage),
                            at(it.startTime, startZoneOffset),
                            at(it.endTime, endZoneOffset),
                        )
                    },
                ),
            )
        else -> null
    }

private fun Record.activityRecord(totals: SessionTotals): HealthRecord? =
    when (this) {
        is StepsRecord ->
            interval(
                HealthType.STEPS,
                metadata,
                at(startTime, startZoneOffset),
                at(endTime, endZoneOffset),
                HealthData.Value(count),
            )
        is ActiveCaloriesBurnedRecord ->
            interval(
                HealthType.ACTIVE_ENERGY,
                metadata,
                at(startTime, startZoneOffset),
                at(endTime, endZoneOffset),
                HealthData.Value(energy.inKilocalories),
            )
        is TotalCaloriesBurnedRecord ->
            interval(
                HealthType.TOTAL_ENERGY,
                metadata,
                at(startTime, startZoneOffset),
                at(endTime, endZoneOffset),
                HealthData.Value(energy.inKilocalories),
            )
        is ExerciseSessionRecord ->
            interval(
                HealthType.EXERCISE,
                metadata,
                at(startTime, startZoneOffset),
                at(endTime, endZoneOffset),
                HealthData.Exercise(
                    exerciseType = exerciseTypeName(exerciseType),
                    title = title,
                    activeKcal = totals.activeKcal,
                    totalKcal = totals.totalKcal,
                    steps = totals.steps,
                    distanceM = totals.distanceM,
                    elevationGainM = totals.elevationGainM,
                    maxSpeedMps = totals.maxSpeedMps,
                ),
            )
        else -> null
    }

private fun at(
    time: Instant,
    offset: ZoneOffset?,
): OffsetDateTime = time.atOffset(offset ?: ZoneOffset.UTC)

private fun single(
    type: HealthType,
    metadata: Metadata,
    time: Instant,
    offset: ZoneOffset?,
    value: Number,
) = HealthRecord(
    id = metadata.id,
    type = type,
    startAt = at(time, offset),
    source = metadata.dataOrigin.packageName,
    data = HealthData.Value(value),
)

private fun interval(
    type: HealthType,
    metadata: Metadata,
    start: OffsetDateTime,
    end: OffsetDateTime,
    data: HealthData,
) = HealthRecord(metadata.id, type, start, end, metadata.dataOrigin.packageName, data)
