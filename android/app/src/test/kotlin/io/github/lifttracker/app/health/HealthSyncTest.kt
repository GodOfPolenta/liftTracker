// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.health

import io.github.lifttracker.app.sync.HttpResult
import io.github.lifttracker.app.sync.ServerApi
import io.github.lifttracker.app.sync.ServerConfig
import io.github.lifttracker.core.health.HealthChange
import io.github.lifttracker.core.health.HealthData
import io.github.lifttracker.core.health.HealthRecord
import io.github.lifttracker.core.health.HealthType
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

class HealthSyncTest {
    private val source = FakeSource()
    private val store = FakeStore()
    private val api = FakeApi()
    private var config: ServerConfig? = ServerConfig("http://server", "lt_test")
    private var time = Instant.parse("2026-12-22T10:00:00Z")
    private val sync = HealthSync(source, store, { config }, api) { time }

    @Test
    fun `the first run reads 30 days and saves the token after the upload`() =
        runTest {
            sync.sync()
            assertEquals(time - Duration.ofDays(30), source.since)
            assertEquals("full-1", store.savedToken)
            assertEquals(1, store.status.value.lastSent)
        }

    @Test
    fun `later runs send the changes`() =
        runTest {
            sync.sync()
            source.page = HealthChangesPage(listOf(HealthChange.Delete("gone")), "next", hasMore = false)
            sync.sync()
            assertEquals("next", store.savedToken)
            assertEquals("""{"records":[],"deleted_ids":["gone"]}""", api.bodies.last())
        }

    @Test
    fun `a failed upload keeps the token`() =
        runTest {
            sync.sync()
            source.page = HealthChangesPage(listOf(HealthChange.Delete("gone")), "next", hasMore = false)
            api.code = 500
            sync.sync()
            assertEquals("full-1", store.savedToken)
            assertEquals(HealthError.SERVER, store.status.value.error)
        }

    @Test
    fun `a failed first run saves no token`() =
        runTest {
            api.code = null
            sync.sync()
            assertNull(store.savedToken)
            assertEquals(HealthError.UNREACHABLE, store.status.value.error)
        }

    @Test
    fun `an expired token, another server or other permissions read everything again`() =
        runTest {
            sync.sync()
            source.page = null
            sync.sync()
            assertEquals("full-2", store.savedToken)
            config = ServerConfig("http://other", "lt_test")
            sync.sync()
            assertEquals("full-3", store.savedToken)
            source.granted = setOf(HealthType.STEPS, HealthType.SLEEP)
            sync.sync()
            assertEquals("full-4", store.savedToken)
            source.metrics = setOf(SessionMetric.DISTANCE)
            sync.sync()
            assertEquals("full-5", store.savedToken)
            source.metrics = setOf(SessionMetric.DISTANCE, SessionMetric.MAX_SPEED)
            sync.sync()
            assertEquals("full-6", store.savedToken)
        }

    @Test
    fun `the token of a version that read more types is never used again`() =
        runTest {
            // 0.9.2 also followed these; the update takes their permissions away.
            source.granted = setOf(HealthType.STEPS, HealthType.LEAN_MASS, HealthType.ACTIVE_ENERGY)
            sync.sync()
            source.granted = setOf(HealthType.STEPS)
            source.page = HealthChangesPage(listOf(HealthChange.Delete("gone")), "next", hasMore = false)
            sync.sync()
            assertEquals(emptyList<String>(), source.askedTokens)
            assertEquals("full-2", store.savedToken)
            assertTrue(api.bodies.none { "gone" in it })
            sync.sync()
            assertEquals(listOf("full-2"), source.askedTokens)
        }

    @Test
    fun `nothing happens without a server, the health store or permissions`() =
        runTest {
            config = null
            sync.sync()
            config = ServerConfig("http://server", "lt_test")
            source.availability = HealthAvailability.UNAVAILABLE
            sync.sync()
            source.availability = HealthAvailability.AVAILABLE
            source.granted = emptySet()
            sync.sync()
            source.metrics = SessionMetric.entries.toSet()
            sync.sync()
            assertEquals(0, api.bodies.size)
            assertEquals(0L, store.lastAttemptAt)
        }

    @Test
    fun `automatic syncs are six hours apart`() =
        runTest {
            sync.syncIfDue()
            time += Duration.ofHours(5)
            sync.syncIfDue()
            assertEquals(1, api.bodies.size)
            time += Duration.ofHours(1)
            source.page = HealthChangesPage(listOf(HealthChange.Delete("x")), "next", hasMore = false)
            sync.syncIfDue()
            assertEquals(2, api.bodies.size)
        }

    private class FakeSource : HealthSource {
        var availability = HealthAvailability.AVAILABLE
        var granted = setOf(HealthType.STEPS)
        var metrics = emptySet<SessionMetric>()
        var page: HealthChangesPage? = null
        var since: Instant? = null
        private var tokens = 0
        val askedTokens = mutableListOf<String>()

        override fun availability() = availability

        override suspend fun grantedTypes() = granted

        override suspend fun grantedMetrics() = metrics

        override suspend fun changesToken(types: Set<HealthType>) = "full-${++tokens}"

        override suspend fun changes(token: String): HealthChangesPage? {
            askedTokens += token
            return page
        }

        override suspend fun recordsSince(
            types: Set<HealthType>,
            since: Instant,
            onPage: suspend (List<HealthRecord>) -> Unit,
        ) {
            this.since = since
            val at = since.atOffset(ZoneOffset.UTC)
            onPage(listOf(HealthRecord("a", HealthType.STEPS, at, data = HealthData.Value(5L))))
        }
    }

    private class FakeStore : HealthStateStore {
        override val status = MutableStateFlow(HealthSyncStatus())
        override var lastAttemptAt = 0L
        var savedToken: String? = null
        private var scope: String? = null

        override fun token(scope: String) = savedToken.takeIf { this.scope == scope }

        override fun saveToken(
            token: String,
            scope: String,
        ) {
            savedToken = token
            this.scope = scope
        }

        override fun setRunning(running: Boolean) {
            status.value = status.value.copy(running = running)
        }

        override fun recordSuccess(
            at: Long,
            sent: Int,
            skipped: Int,
        ) {
            status.value = status.value.copy(lastSyncAt = at, lastSent = sent, lastSkipped = skipped, error = null)
        }

        override fun recordError(error: HealthError) {
            status.value = status.value.copy(error = error)
        }
    }

    private class FakeApi : ServerApi() {
        var code: Int? = 200
        val bodies = mutableListOf<String>()

        override suspend fun postHealthRecords(
            config: ServerConfig,
            json: String,
        ): HttpResult {
            bodies += json
            return HttpResult(code)
        }
    }
}
