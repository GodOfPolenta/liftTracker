// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.health

import io.github.lifttracker.core.health.HealthChange
import io.github.lifttracker.core.health.HealthRecord
import io.github.lifttracker.core.health.HealthType
import java.time.Instant

enum class HealthAvailability { AVAILABLE, UPDATE_REQUIRED, UNAVAILABLE }

data class HealthChangesPage(
    val changes: List<HealthChange>,
    val nextToken: String,
    val hasMore: Boolean,
)

/** The phone's health store, as far as the sync needs it. All calls but [availability] need it available. */
interface HealthSource {
    fun availability(): HealthAvailability

    /** Types the user allows to be read. */
    suspend fun grantedTypes(): Set<HealthType>

    /** Activity totals the user allows to be read, beyond the types. */
    suspend fun grantedMetrics(): Set<SessionMetric>

    suspend fun changesToken(types: Set<HealthType>): String

    /** Changes since [token]; null when the token has expired. */
    suspend fun changes(token: String): HealthChangesPage?

    suspend fun recordsSince(
        types: Set<HealthType>,
        since: Instant,
        onPage: suspend (List<HealthRecord>) -> Unit,
    )
}
