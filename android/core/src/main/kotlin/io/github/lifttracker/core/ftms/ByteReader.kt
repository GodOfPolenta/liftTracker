// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.ftms

/** Little-endian reader over a BLE characteristic value. Throws [MalformedFtmsData] when data runs out. */
internal class ByteReader(
    private val bytes: ByteArray,
) {
    private var offset = 0

    val remaining: Int get() = bytes.size - offset

    fun u8(): Int = next()

    fun u16(): Int = next() or (next() shl BYTE_BITS)

    fun s16(): Int = u16().toShort().toInt()

    fun u24(): Int = u16() or (next() shl (2 * BYTE_BITS))

    fun u32(): Long = u16().toLong() or (u16().toLong() shl (2 * BYTE_BITS))

    private fun next(): Int {
        if (offset >= bytes.size) throw MalformedFtmsData("value ended at byte $offset")
        return bytes[offset++].toInt() and BYTE_MASK
    }

    private companion object {
        const val BYTE_BITS = 8
        const val BYTE_MASK = 0xFF
    }
}

/** A characteristic value that does not match the FTMS layout. */
class MalformedFtmsData(
    message: String,
) : IllegalArgumentException(message)

/** Lower-case hex with a space between bytes, for logs and debug screens. */
fun ByteArray.toHex(): String = joinToString(" ") { "%02x".format(it) }
