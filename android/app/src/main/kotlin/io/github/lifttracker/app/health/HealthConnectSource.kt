// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.health

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.changes.DeletionChange
import androidx.health.connect.client.changes.UpsertionChange
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ElevationGainedRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.SpeedRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ChangesTokenRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import io.github.lifttracker.core.health.HealthChange
import io.github.lifttracker.core.health.HealthRecord
import io.github.lifttracker.core.health.HealthType
import java.time.Instant
import kotlin.reflect.KClass

/** Reads Health Connect. Exercise routes are never asked for. */
class HealthConnectSource(
    private val context: Context,
) : HealthSource {
    // Only creatable when Health Connect is available.
    private val client by lazy { HealthConnectClient.getOrCreate(context) }

    override fun availability(): HealthAvailability =
        when (HealthConnectClient.getSdkStatus(context)) {
            HealthConnectClient.SDK_AVAILABLE -> HealthAvailability.AVAILABLE
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> HealthAvailability.UPDATE_REQUIRED
            else -> HealthAvailability.UNAVAILABLE
        }

    override suspend fun grantedTypes(): Set<HealthType> {
        val granted = client.permissionController.getGrantedPermissions()
        return HealthType.entries.filter { it.readPermission in granted }.toSet()
    }

    override suspend fun grantedMetrics(): Set<SessionMetric> {
        val granted = client.permissionController.getGrantedPermissions()
        return SessionMetric.entries.filter { it.readPermission in granted }.toSet()
    }

    override suspend fun changesToken(types: Set<HealthType>): String =
        client.getChangesToken(ChangesTokenRequest(recordTypes = types.map { it.recordClass }.toSet()))

    override suspend fun changes(token: String): HealthChangesPage? {
        val response = client.getChanges(token)
        if (response.changesTokenExpired) return null
        val granted = grantedTypes()
        val metrics = grantedMetrics()
        val changes =
            response.changes.mapNotNull { change ->
                when (change) {
                    is UpsertionChange -> map(change.record, granted, metrics)?.let { HealthChange.Upsert(it) }
                    is DeletionChange -> HealthChange.Delete(change.recordId)
                    else -> null
                }
            }
        return HealthChangesPage(changes, response.nextChangesToken, response.hasMore)
    }

    override suspend fun recordsSince(
        types: Set<HealthType>,
        since: Instant,
        onPage: suspend (List<HealthRecord>) -> Unit,
    ) {
        val metrics = grantedMetrics()
        for (type in types) read(type.recordClass, { map(it, types, metrics) }, since, onPage)
    }

    private suspend fun <T : Record> read(
        recordClass: KClass<T>,
        convert: suspend (T) -> HealthRecord?,
        since: Instant,
        onPage: suspend (List<HealthRecord>) -> Unit,
    ) {
        var page: String? = null
        do {
            val response =
                client.readRecords(
                    ReadRecordsRequest(
                        recordType = recordClass,
                        timeRangeFilter = TimeRangeFilter.after(since),
                        pageSize = PAGE_SIZE,
                        pageToken = page,
                    ),
                )
            onPage(response.records.mapNotNull { convert(it) })
            page = response.pageToken
        } while (!page.isNullOrEmpty())
    }

    private suspend fun map(
        record: Record,
        granted: Set<HealthType>,
        metrics: Set<SessionMetric>,
    ): HealthRecord? =
        if (record is ExerciseSessionRecord) {
            record.toHealthRecord(totals(record, sessionAggregates(granted, metrics)))
        } else {
            record.toHealthRecord()
        }

    /** What the app that recorded the session also wrote for its time span, as far as it may be read. */
    private suspend fun totals(
        session: ExerciseSessionRecord,
        aggregates: Set<AggregateMetric<*>>,
    ): SessionTotals {
        if (aggregates.isEmpty() || !session.startTime.isBefore(session.endTime)) return SessionTotals()
        val result =
            client.aggregate(
                AggregateRequest(
                    metrics = aggregates,
                    timeRangeFilter = TimeRangeFilter.between(session.startTime, session.endTime),
                    dataOriginFilter = setOf(session.metadata.dataOrigin),
                ),
            )
        return SessionTotals(
            activeKcal = result[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.inKilocalories,
            totalKcal = result[TotalCaloriesBurnedRecord.ENERGY_TOTAL]?.inKilocalories,
            steps = result[StepsRecord.COUNT_TOTAL],
            distanceM = result[DistanceRecord.DISTANCE_TOTAL]?.inMeters,
            elevationGainM = result[ElevationGainedRecord.ELEVATION_GAINED_TOTAL]?.inMeters,
            maxSpeedMps = result[SpeedRecord.SPEED_MAX]?.inMetersPerSecond,
        )
    }

    private companion object {
        const val PAGE_SIZE = 500
    }
}
