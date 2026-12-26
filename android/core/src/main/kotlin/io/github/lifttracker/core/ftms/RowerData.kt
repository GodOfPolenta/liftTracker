// SPDX-License-Identifier: AGPL-3.0-or-later

@file:Suppress("MagicNumber") // The flag bits and field sizes of the standard.

package io.github.lifttracker.core.ftms

/** Rower Data (2ad1). The pace becomes a speed. */
object RowerData {
    private const val HALVES = 0.5
    private const val PACE_METRES = 500.0
    private const val NO_PACE = 0xFFFF

    // Bytes announced by each flag bit, with a resistance of one byte.
    private val SIZES = intArrayOf(3, 1, 3, 2, 2, 2, 2, 1, 5, 1, 1, 2, 2)

    fun parse(value: ByteArray): MachineData {
        val r = ByteReader(value)
        val flags = r.u16()
        val byteResistance = hasByteResistance(value.size, flags, 2, SIZES)
        var d = MachineData()
        if (!flags.has(0)) {
            d = d.copy(cadencePerMin = r.u8() * HALVES)
            r.skip(2)
        }
        if (flags.has(1)) r.skip(1)
        if (flags.has(2)) d = d.copy(totalDistanceM = r.u24())
        if (flags.has(3)) d = d.copy(speedMps = speed(r.u16()))
        if (flags.has(4)) d = d.copy(averageSpeedMps = speed(r.u16()))
        if (flags.has(5)) d = d.copy(powerOutputW = r.s16())
        if (flags.has(6)) r.skip(2)
        if (flags.has(7)) d = d.copy(resistanceLevel = (if (byteResistance) r.u8() else r.s16()).toDouble())
        return d.readEffort(r, flags, bit = 8)
    }

    /** [pace] is in seconds per 500 m. */
    private fun speed(pace: Int) = if (pace == 0 || pace == NO_PACE) 0.0 else PACE_METRES / pace
}
