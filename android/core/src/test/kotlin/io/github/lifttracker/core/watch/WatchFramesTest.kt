// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.ByteArrayOutputStream
import java.util.zip.GZIPOutputStream
import kotlin.random.Random

class WatchFramesTest {
    private val message = """{"name":"Panca piana — è","n":[${(1..400).joinToString()}]}"""

    private fun WatchFrameReader.feed(frames: List<ByteArray>) = frames.mapNotNull(::accept)

    @Test
    fun `round trip at small and normal MTUs`() {
        listOf(2, 3, 20, 244).forEach { max ->
            val frames = WatchFrames.encode(message, max)
            assertTrue(frames.all { it.size <= max })
            assertEquals(listOf(message), WatchFrameReader().feed(frames))
        }
    }

    @Test
    fun `two messages in a row`() {
        val reader = WatchFrameReader()
        val both = WatchFrames.encode(message, 20) + WatchFrames.encode("{}", 20)
        assertEquals(listOf(message, "{}"), reader.feed(both))
    }

    @Test
    fun `an unfinished message is discarded by the next first frame`() {
        val reader = WatchFrameReader()
        assertTrue(reader.feed(WatchFrames.encode(message, 20).dropLast(1)).isEmpty())
        assertEquals(listOf("{}"), reader.feed(WatchFrames.encode("{}", 20)))
    }

    @Test
    fun `truncated, out of order and broken input is dropped`() {
        val frames = WatchFrames.encode(message, 20)
        assertTrue(WatchFrameReader().feed(frames.drop(1)).isEmpty())
        assertTrue(WatchFrameReader().feed(frames.take(1) + frames.drop(2)).isEmpty())
        assertNull(WatchFrameReader().accept(ByteArray(0)))
        assertNull(WatchFrameReader().accept(byteArrayOf(3, 1, 2, 3)))
        assertNull(WatchFrameReader().accept(byteArrayOf(0x40, 1)))
        val cut = frames.first().copyOf().also { it[0] = 3 }
        assertNull(WatchFrameReader().accept(cut))
    }

    @Test
    fun `a zip bomb is not inflated past the limit`() {
        val out = ByteArrayOutputStream()
        GZIPOutputStream(out).use { it.write(ByteArray(WatchProtocol.MAX_MESSAGE_BYTES + 1)) }
        assertNull(WatchFrameReader().accept(byteArrayOf(3) + out.toByteArray()))
    }

    @Test
    fun `too large messages are neither sent nor received`() {
        val big = "a".repeat(WatchProtocol.MAX_MESSAGE_BYTES + 1)
        assertTrue(WatchFrames.encode(big, 244).isEmpty())
        val reader = WatchFrameReader()
        assertNull(reader.accept(byteArrayOf(1) + Random(1).nextBytes(WatchProtocol.MAX_COMPRESSED_BYTES + 1)))
        assertNull(reader.accept(byteArrayOf(2)))
    }
}
