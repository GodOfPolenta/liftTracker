// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream

/** A message as gzip cut into frames with one byte of flags (`docs/watch-protocol.md`). */
object WatchFrames {
    /** The frames of [json], each at most [maxFrame] bytes; empty when the message is too large to be sent. */
    fun encode(
        json: String,
        maxFrame: Int,
    ): List<ByteArray> {
        require(maxFrame >= 2) { "a frame holds the flags and at least one byte" }
        val raw = json.encodeToByteArray()
        if (raw.size > WatchProtocol.MAX_MESSAGE_BYTES) return emptyList()
        val out = ByteArrayOutputStream()
        GZIPOutputStream(out).use { it.write(raw) }
        val data = out.toByteArray()
        if (data.size > WatchProtocol.MAX_COMPRESSED_BYTES) return emptyList()
        val chunk = maxFrame - 1
        return (data.indices step chunk).map { start ->
            val end = minOf(start + chunk, data.size)
            var flags = 0
            if (start == 0) flags = WatchProtocol.FLAG_FIRST
            if (end == data.size) flags = flags or WatchProtocol.FLAG_LAST
            byteArrayOf(flags.toByte()) + data.copyOfRange(start, end)
        }
    }
}

/** Puts the frames of one sender together again. Broken, oversize or out-of-order input is dropped. */
class WatchFrameReader {
    private var buffer: ByteArrayOutputStream? = null

    /** The message, when [frame] completes one; null otherwise. */
    fun accept(frame: ByteArray): String? {
        val flags = frame.firstOrNull()?.toInt()
        if (flags != null && flags and FLAGS.inv() == 0) {
            if (flags and WatchProtocol.FLAG_FIRST != 0) buffer = ByteArrayOutputStream()
            return buffer?.let { append(it, frame, flags and WatchProtocol.FLAG_LAST != 0) }
        }
        buffer = null
        return null
    }

    private fun append(
        message: ByteArrayOutputStream,
        frame: ByteArray,
        last: Boolean,
    ): String? {
        val tooLarge = message.size() + frame.size - 1 > WatchProtocol.MAX_COMPRESSED_BYTES
        if (!tooLarge) message.write(frame, 1, frame.size - 1)
        if (tooLarge || last) buffer = null
        return if (last && !tooLarge) inflate(message.toByteArray()) else null
    }

    private fun inflate(data: ByteArray): String? =
        try {
            GZIPInputStream(ByteArrayInputStream(data)).use(::readLimited)?.let(::decodeUtf8)
        } catch (_: IOException) {
            null
        }

    /** Stops inflating past the limit, so a small message cannot fill the memory. */
    private fun readLimited(input: InputStream): ByteArray? {
        val out = ByteArrayOutputStream()
        val chunk = ByteArray(CHUNK)
        var n = input.read(chunk)
        while (n >= 0 && out.size() + n <= WatchProtocol.MAX_MESSAGE_BYTES) {
            out.write(chunk, 0, n)
            n = input.read(chunk)
        }
        return if (n < 0) out.toByteArray() else null
    }

    private fun decodeUtf8(bytes: ByteArray): String? =
        try {
            Charsets.UTF_8
                .newDecoder()
                .decode(ByteBuffer.wrap(bytes))
                .toString()
        } catch (_: CharacterCodingException) {
            null
        }

    private companion object {
        const val CHUNK = 4096
        const val FLAGS = WatchProtocol.FLAG_FIRST or WatchProtocol.FLAG_LAST
    }
}
