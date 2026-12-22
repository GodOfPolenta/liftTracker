// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.app.sync.HttpResult
import io.github.lifttracker.app.sync.ServerApi
import io.github.lifttracker.app.sync.ServerConfig
import io.github.lifttracker.core.cardio.CardioJson
import io.github.lifttracker.core.cardio.CardioSession
import io.github.lifttracker.core.cardio.CardioSummary
import io.github.lifttracker.core.sync.UploadError
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.time.Instant

class CardioSyncTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val api = FakeApi()
    private var config: ServerConfig? = ServerConfig("http://server", "lt_test")
    private val store by lazy { CardioStore(folder.root) }
    private val sync by lazy { CardioSync(store, { config }, api) }

    private fun saved(
        id: String,
        hour: Int,
    ) {
        val at = Instant.parse("2026-12-22T%02d:00:00Z".format(hour))
        val session = CardioSession(id, "Treadmill", at, at, "UTC", null, CardioSummary(0), emptyList(), at)
        store.writeDraft(id, CardioJson.encode(session))
        store.save(id)
        sync.refresh()
    }

    private fun uploaded() =
        sync.list.value.sessions
            .associate { it.header.id to it.uploaded }

    @Test
    fun `saved sessions are sent once, oldest first`() =
        runTest {
            saved("b", 11)
            saved("a", 10)
            sync.syncPending()
            sync.syncPending()
            assertEquals(listOf("a", "b"), api.ids)
            assertEquals(mapOf("b" to true, "a" to true), uploaded())
            assertNull(sync.list.value.error)
        }

    @Test
    fun `without a server they stay local`() =
        runTest {
            config = null
            saved("a", 10)
            sync.syncPending()
            assertEquals(emptyList<String>(), api.ids)
            assertEquals(mapOf("a" to false), uploaded())
        }

    @Test
    fun `an unreachable server keeps them waiting until the next try`() =
        runTest {
            saved("a", 10)
            saved("b", 11)
            api.code = null
            sync.syncPending()
            assertEquals(listOf("a"), api.ids)
            assertEquals(UploadError.UNREACHABLE, sync.list.value.error)
            api.code = 200
            sync.syncPending()
            assertEquals(mapOf("b" to true, "a" to true), uploaded())
            assertNull(sync.list.value.error)
        }

    @Test
    fun `a rejected session does not stop the others`() =
        runTest {
            saved("a", 10)
            saved("b", 11)
            api.rejected = "a"
            sync.syncPending()
            assertEquals(mapOf("b" to true, "a" to false), uploaded())
            assertEquals(UploadError.REJECTED, sync.list.value.error)
        }

    @Test
    fun `a newer copy on the server counts as uploaded`() =
        runTest {
            saved("a", 10)
            api.code = 409
            sync.syncPending()
            assertEquals(mapOf("a" to true), uploaded())
        }

    @Test
    fun `drafts are not sent and deleting is local`() =
        runTest {
            saved("a", 10)
            val json = store.json("a")!!.replace("\"id\":\"a\"", "\"id\":\"d\"")
            store.writeDraft("d", json)
            sync.delete("a")
            sync.syncPending()
            assertEquals(emptyList<String>(), api.ids)
            assertEquals(emptyMap<String, Boolean>(), uploaded())
            assertEquals("d", store.draft()?.id)
        }

    private class FakeApi : ServerApi() {
        var code: Int? = 200
        var rejected: String? = null
        val ids = mutableListOf<String>()

        override suspend fun putCardio(
            config: ServerConfig,
            sessionId: String,
            json: String,
        ): HttpResult {
            ids += sessionId
            return HttpResult(if (sessionId == rejected) 400 else code)
        }
    }
}
