// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.health

/** Totals of a session, which Health Connect keeps in records of their own. */
data class SessionTotals(
    val activeKcal: Double? = null,
    val totalKcal: Double? = null,
    val steps: Long? = null,
    val distanceM: Double? = null,
    val elevationGainM: Double? = null,
    val maxSpeedMps: Double? = null,
)
