// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class WatchHeartTest {
    @Test
    fun `means of windows aligned to Unix time, rounded to a tenth`() {
        val sampler = HeartSampler()
        assertNull(sampler.add(1_002_000, 100.0))
        assertNull(sampler.add(1_003_000, 101.0))
        assertNull(sampler.add(1_004_999, 101.0))
        assertEquals(HeartSample(1_000, 100.7), sampler.add(1_005_000, 120.0))
        assertNull(sampler.flush(1_009_999))
        assertEquals(HeartSample(1_005, 120.0), sampler.flush(1_010_000))
        assertNull(sampler.flush(1_020_000))
    }

    @Test
    fun `readings delivered together after a pause fill the windows they were measured in`() {
        val now = 1_060_000L
        val nowNs = 500_000_000_000L
        val sampler = HeartSampler()
        val samples =
            listOf(30, 25, 20, 15).mapNotNull { secondsAgo ->
                val age = readingAgeMs(nowNs - secondsAgo * 1_000_000_000L, nowNs)
                sampler.add(now - age, 100.0 + secondsAgo)
            }
        assertEquals(listOf(HeartSample(1_030, 130.0), HeartSample(1_035, 125.0), HeartSample(1_040, 120.0)), samples)
        assertEquals(HeartSample(1_045, 115.0), sampler.flush(now))
    }

    @Test
    fun `an age that cannot be true counts as none`() {
        assertEquals(0, readingAgeMs(eventNs = 2_000_000, nowNs = 1_000_000))
        assertEquals(0, readingAgeMs(eventNs = 0, nowNs = 3_600_000_000_000))
        assertEquals(1, readingAgeMs(eventNs = 1_000_000, nowNs = 2_000_000))
    }

    @Test
    fun `invalid readings and empty windows give nothing`() {
        val sampler = HeartSampler()
        assertNull(sampler.add(1_000_000, 0.0))
        assertNull(sampler.add(1_000_000, -3.0))
        assertNull(sampler.add(1_000_000, Double.NaN))
        assertNull(sampler.finish())
    }

    @Test
    fun `times stay increasing when the clock is set back`() {
        val sampler = HeartSampler(lastTime = 1_000)
        sampler.add(1_001_000, 90.0)
        assertNull(sampler.finish())
        sampler.add(1_006_000, 91.0)
        assertEquals(HeartSample(1_005, 91.0), sampler.add(500_000, 92.0))
        assertNull(sampler.add(1_007_000, 93.0))
        assertNull(sampler.finish())
        sampler.add(1_010_000, 94.0)
        assertEquals(HeartSample(1_010, 94.0), sampler.finish())
    }

    @Test
    fun `buffer acknowledges, keeps the newest time and at most 12 hours`() {
        var buffer = HeartBuffer()
        (1..HeartBuffer.MAX_SAMPLES + 2).forEach { buffer = buffer.add("w", HeartSample(it * 5L, 100.0)) }
        assertEquals(8_640, buffer.entries.size)
        assertEquals(
            15L,
            buffer.entries
                .first()
                .sample.time,
        )
        assertEquals(buffer, buffer.add("w", HeartSample(10, 100.0)))
        assertEquals(buffer, buffer.acknowledge(null))
        val none = buffer.acknowledge(buffer.lastTime)
        assertEquals(emptyList<HeartEntry>(), none.entries)
        assertEquals(buffer.lastTime, none.lastTime)
        assertNull(none.message("a"))
    }

    @Test
    fun `message holds the oldest workout only, at most 720 samples`() {
        val two = HeartBuffer().add("a", HeartSample(5, 128.0)).add("a", HeartSample(10, 130.5))
        assertEquals(
            """{"schema":"lifttracker.watch-heart/1","watch":"x","workout":"a","samples":[[5,128],[10,130.5]]}""",
            two.add("b", HeartSample(15, 90.0)).message("x"),
        )
        var long = HeartBuffer()
        (1..800).forEach { long = long.add("a", HeartSample(it * 5L, 100.0)) }
        val message = long.message("x")!!
        assertEquals(true, message.endsWith("[3600,100]]}"))
        assertEquals(80, long.acknowledge(3_600).entries.size)
    }

    @Test
    fun `stored and read again, broken lines skipped`() {
        val buffer = HeartBuffer().add("a", HeartSample(5, 128.0)).add("b", HeartSample(10, 130.5))
        assertEquals(buffer, HeartBuffer.parse(buffer.serialise()))
        val appended = buffer.serialise() + HeartBuffer.line(HeartEntry("b", HeartSample(15, 99.0)))
        assertEquals(buffer.add("b", HeartSample(15, 99.0)), HeartBuffer.parse(appended))
        assertEquals(buffer, HeartBuffer.parse(buffer.serialise() + "[20,12"))
        val empty = buffer.acknowledge(10)
        assertEquals(empty, HeartBuffer.parse(empty.serialise()))
        assertEquals(HeartBuffer(), HeartBuffer.parse(""))
    }

    @Test
    fun `live message and back, nothing else is one`() {
        val message = WatchLive.message("x", LiveReading(131, 1_797_955_088_000))
        assertEquals(
            """{"schema":"lifttracker.watch-live/1","watch":"x","bpm":131,"at_ms":1797955088000}""",
            message,
        )
        assertEquals(LiveReading(131, 1_797_955_088_000), WatchLive.parse(message))
        listOf(
            "",
            "[]",
            "{}",
            EventQueue().message("x"),
            HeartBuffer().add("a", HeartSample(5, 1.0)).message("x")!!,
            """{"schema":"lifttracker.watch-live/1","bpm":"a","at_ms":1}""",
        ).forEach { assertNull(WatchLive.parse(it), it) }
    }

    @Test
    fun `heart acknowledgements of a snapshot, absent is empty`() {
        val start = """{"schema":"lifttracker.watch/1","workout":null"""
        assertEquals(emptyMap<String, Long>(), WatchSnapshot.parse("$start}")!!.heartAcks)
        assertEquals(mapOf("a" to 7L), WatchSnapshot.parse("""$start,"heart_acks":{"a":7}}""")!!.heartAcks)
    }
}
