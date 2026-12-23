// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.cardio

import io.github.lifttracker.core.heartrate.HeartSource
import java.time.Instant

/** One row every [CardioRecorder.WINDOW_S] seconds (docs/data-model.md, "Cardio session"). */
data class CardioSample(
    val tS: Int,
    val speedMps: Double?,
    val inclinePercent: Double?,
    /** Metres since the start of the session, as counted by the machine; null when it sends no distance. */
    val distanceM: Double?,
    val hrBpm: Double?,
)

data class CardioSummary(
    val durationS: Long,
    val distanceM: Double? = null,
    val avgSpeedMps: Double? = null,
    val maxSpeedMps: Double? = null,
    val avgInclinePercent: Double? = null,
    val elevationGainM: Double? = null,
    val avgHrBpm: Double? = null,
    val maxHrBpm: Double? = null,
    val energyKcal: Int? = null,
)

/** A finished treadmill session. */
data class CardioSession(
    val id: String,
    val name: String,
    val startedAt: Instant,
    val endedAt: Instant,
    val timeZone: String,
    val machine: String?,
    val summary: CardioSummary,
    val samples: List<CardioSample>,
    val updatedAt: Instant,
    val hrSource: HeartSource? = null,
    /** The range held with the incline, the last one used; null when it never was. */
    val hrTarget: HeartRange? = null,
)
