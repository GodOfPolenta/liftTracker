// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.health

import io.github.lifttracker.app.sync.ServerApi
import io.github.lifttracker.app.sync.ServerConfig
import io.github.lifttracker.core.health.HealthBatches
import io.github.lifttracker.core.health.HealthDelta
import io.github.lifttracker.core.health.HealthType
import io.github.lifttracker.core.sync.UploadError
import io.github.lifttracker.core.sync.UploadRules
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import java.security.MessageDigest
import java.time.Duration
import java.time.Instant

/** Why the last sync failed. */
enum class HealthError { UNREACHABLE, UNAUTHORIZED, SERVER, REJECTED, READ_FAILED }

private class UploadFailed(
    val error: HealthError,
) : Exception()

private class Counts {
    var sent = 0
    var skipped = 0
}

/**
 * Copies the health store to the backend. The first run, an expired token, another server or another set of
 * permissions read the last 30 days; later runs send only the changes. The stored token only advances after
 * the upload of what it covers.
 */
class HealthSync(
    private val source: HealthSource,
    private val store: HealthStateStore,
    private val server: () -> ServerConfig?,
    private val api: ServerApi,
    private val now: () -> Instant = Instant::now,
) {
    private val lock = Mutex()

    val status: StateFlow<HealthSyncStatus> get() = store.status

    fun availability(): HealthAvailability = source.availability()

    suspend fun grantedTypes(): Set<HealthType> =
        if (availability() == HealthAvailability.AVAILABLE) orNone(source::grantedTypes) else emptySet()

    suspend fun grantedMetrics(): Set<SessionMetric> =
        if (availability() == HealthAvailability.AVAILABLE) orNone(source::grantedMetrics) else emptySet()

    /** Automatic sync, at most once every [MIN_INTERVAL]. */
    suspend fun syncIfDue() {
        val elapsed = now().toEpochMilli() - store.lastAttemptAt
        // A negative time means the clock was moved back: do not wait for it to catch up.
        if (elapsed in 0 until MIN_INTERVAL.toMillis()) return
        sync()
    }

    /** Does nothing without a server, a health store or a permitted type, or while a sync is already running. */
    @Suppress("TooGenericExceptionCaught", "SwallowedException")
    suspend fun sync() {
        if (!lock.tryLock()) return
        try {
            val config = server() ?: return
            if (availability() != HealthAvailability.AVAILABLE) return
            val types = source.grantedTypes()
            if (types.isEmpty()) return
            store.lastAttemptAt = now().toEpochMilli()
            store.setRunning(true)
            val counts = Counts()
            run(config, types, counts)
            store.recordSuccess(now().toEpochMilli(), counts.sent, counts.skipped)
        } catch (e: CancellationException) {
            throw e
        } catch (e: UploadFailed) {
            store.recordError(e.error)
        } catch (e: Exception) {
            // Health Connect throws many unrelated types (IPC, permissions, rate limit).
            store.recordError(HealthError.READ_FAILED)
        } finally {
            store.setRunning(false)
            lock.unlock()
        }
    }

    private suspend fun run(
        config: ServerConfig,
        types: Set<HealthType>,
        counts: Counts,
    ) {
        val scope = scopeOf(config, types, source.grantedMetrics())
        val token = store.token(scope)
        if (token == null || !incremental(config, scope, token, counts)) full(config, scope, types, counts)
    }

    /** False when the token has expired. */
    private suspend fun incremental(
        config: ServerConfig,
        scope: String,
        token: String,
        counts: Counts,
    ): Boolean {
        var next = token
        do {
            val page = source.changes(next) ?: return false
            upload(config, HealthDelta.of(page.changes), counts)
            next = page.nextToken
            store.saveToken(next, scope)
        } while (page.hasMore)
        return true
    }

    private suspend fun full(
        config: ServerConfig,
        scope: String,
        types: Set<HealthType>,
        counts: Counts,
    ) {
        // Taken before reading, so that what changes meanwhile is sent by the next run.
        val token = source.changesToken(types)
        source.recordsSince(types, now() - HISTORY) { upload(config, HealthDelta(records = it), counts) }
        store.saveToken(token, scope)
    }

    private suspend fun upload(
        config: ServerConfig,
        delta: HealthDelta,
        counts: Counts,
    ) {
        val batches = HealthBatches.of(delta)
        counts.skipped += batches.skipped
        for (request in batches.requests) {
            val code = api.postHealthRecords(config, request.json).code
            errorOf(code)?.let { throw UploadFailed(it) }
            counts.sent += request.records
        }
    }

    private fun errorOf(code: Int?): HealthError? {
        if (code == null) return HealthError.UNREACHABLE
        return when (UploadRules.workoutError(code)) {
            // A 409 is not an accepted upload here.
            null -> if (code == HTTP_CONFLICT) HealthError.REJECTED else null
            UploadError.UNAUTHORIZED -> HealthError.UNAUTHORIZED
            UploadError.SERVER -> HealthError.SERVER
            else -> HealthError.REJECTED
        }
    }

    companion object {
        val MIN_INTERVAL: Duration = Duration.ofHours(6)
        val HISTORY: Duration = Duration.ofDays(30)
        private const val HTTP_CONFLICT = 409
    }
}

/** The health store may fail here too; the screen then shows no permission. */
@Suppress("TooGenericExceptionCaught", "SwallowedException")
private suspend fun <T> orNone(read: suspend () -> Set<T>): Set<T> =
    try {
        read()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        emptySet()
    }

/**
 * What a changes token belongs to: the server and account it was sent to, the types it follows and the
 * activity totals that may be read, so that allowing one later fills it in the recent activities.
 */
private fun scopeOf(
    config: ServerConfig,
    types: Set<HealthType>,
    metrics: Set<SessionMetric>,
): String {
    val permitted = types.map { it.wire } + metrics.map { it.name }
    val text = listOf(config.url, config.token, permitted.sorted().joinToString(",")).joinToString("\n")
    return MessageDigest
        .getInstance("SHA-256")
        .digest(text.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }
}
