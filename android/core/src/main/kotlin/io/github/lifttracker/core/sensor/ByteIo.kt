// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sensor

private const val BYTE_BITS = 8
private const val BYTE_MASK = 0xFF
private const val U32_MASK = 0xFFFF_FFFFL
private const val U16_MASK = 0xFFFFL
private const val U16_BITS = 16
private const val U32_BITS = 32

/** Little-endian writer into a fixed-size buffer. */
class ByteWriter(
    size: Int,
) {
    val bytes = ByteArray(size)
    private var offset = 0

    fun u8(value: Int) {
        bytes[offset++] = (value and BYTE_MASK).toByte()
    }

    fun u16(value: Int) {
        u8(value)
        u8(value shr BYTE_BITS)
    }

    fun s16(value: Int) = u16(value)

    fun u32(value: Long) {
        val v = value and U32_MASK
        u16((v and U16_MASK).toInt())
        u16((v ushr U16_BITS).toInt())
    }

    fun u64(value: Long) {
        u32(value and U32_MASK)
        u32(value ushr U32_BITS)
    }
}

/** Little-endian reader. Throws [IllegalArgumentException] when the value is too short. */
class LeReader(
    private val bytes: ByteArray,
) {
    private var offset = 0

    val remaining: Int get() = bytes.size - offset

    fun u8(): Int {
        require(offset < bytes.size) { "value ended at byte $offset" }
        return bytes[offset++].toInt() and BYTE_MASK
    }

    fun u16(): Int = u8() or (u8() shl BYTE_BITS)

    fun s16(): Int = u16().toShort().toInt()

    fun u32(): Long = u16().toLong() or (u16().toLong() shl U16_BITS)

    fun u64(): Long = u32() or (u32() shl U32_BITS)
}
