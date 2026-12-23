// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.health

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.OffsetDateTime

class HealthBatchesTest {
    private val at = OffsetDateTime.parse("2026-12-20T18:02:00Z")

    private fun record(
        id: String,
        data: HealthData = HealthData.Value(1L),
    ) = HealthRecord(id, HealthType.STEPS, at, data = data)

    private fun size(
        json: String,
        key: String,
    ) = Json
        .parseToJsonElement(json)
        .jsonObject
        .getValue(key)
        .jsonArray.size

    @Test
    fun `nothing to send makes no request`() {
        assertTrue(HealthBatches.of(HealthDelta()).requests.isEmpty())
    }

    @Test
    fun `at most 1000 entries per request, deletions included`() {
        val delta = HealthDelta(List(1500) { record("r$it") }, List(600) { "d$it" })
        val requests = HealthBatches.of(delta).requests
        assertEquals(listOf(1000, 1000, 100), requests.map { it.records + it.deletions })
        assertEquals(1500, requests.sumOf { size(it.json, "records") })
        assertEquals(600, requests.sumOf { size(it.json, "deleted_ids") })
    }

    @Test
    fun `requests stay within the byte limit`() {
        val requests = HealthBatches.of(HealthDelta(List(20) { record("r$it") }), maxBytes = 500).requests
        assertTrue(requests.size > 1)
        assertTrue(requests.all { it.json.toByteArray().size <= 500 })
        assertEquals(20, requests.sumOf { it.records })
    }

    @Test
    fun `a record too big for any request is skipped`() {
        val result = HealthBatches.of(HealthDelta(listOf(record("a"), record("b".repeat(100)))), maxBytes = 150)
        assertEquals(1, result.requests.sumOf { it.records })
        assertEquals(1, result.skipped)
    }

    @Test
    fun `records the backend would refuse are cleaned or skipped`() {
        assertNull(HealthRules.sanitize(record("bad id")))
        assertNull(HealthRules.sanitize(record("a", HealthData.Value(-1.0))))
        assertNull(HealthRules.sanitize(record("a").copy(endAt = at.minusSeconds(1))))
        assertNull(HealthRules.sanitize(record("a", HealthData.HeartRate(listOf(HeartRateSample(at, 0))))))
        val invalid = HealthData.Exercise("running", elevationGainM = -3.0, maxSpeedMps = Double.NaN)
        assertEquals(HealthData.Exercise("running"), HealthRules.sanitize(record("a", invalid))?.data)
    }

    @Test
    fun `the last change of an id wins`() {
        val delta =
            HealthDelta.of(
                listOf(
                    HealthChange.Upsert(record("a")),
                    HealthChange.Delete("b"),
                    HealthChange.Delete("a"),
                    HealthChange.Upsert(record("b")),
                ),
            )
        assertEquals(listOf("b"), delta.records.map { it.id })
        assertEquals(listOf("a"), delta.deletedIds)
    }
}
