// SPDX-License-Identifier: AGPL-3.0-or-later

@file:Suppress("MagicNumber") // The flag bits and field sizes of the standard.

package io.github.lifttracker.core.ftms

/** Indoor Bike Data (2ad2). */
object BikeData {
    private const val HALVES = 0.5

    // Bytes announced by each flag bit, with a resistance of one byte.
    private val SIZES = intArrayOf(2, 2, 2, 2, 3, 1, 2, 2, 5, 1, 1, 2, 2)

    fun parse(value: ByteArray): MachineData {
        val r = ByteReader(value)
        val flags = r.u16()
        val byteResistance = hasByteResistance(value.size, flags, 2, SIZES)
        var d = MachineData()
        if (!flags.has(0)) d = d.copy(speedMps = r.speedMps())
        if (flags.has(1)) d = d.copy(averageSpeedMps = r.speedMps())
        if (flags.has(2)) d = d.copy(cadencePerMin = r.u16() * HALVES)
        if (flags.has(3)) r.skip(2)
        if (flags.has(4)) d = d.copy(totalDistanceM = r.u24())
        if (flags.has(5)) d = d.copy(resistanceLevel = (if (byteResistance) r.u8() else r.s16()).toDouble())
        if (flags.has(6)) d = d.copy(powerOutputW = r.s16())
        if (flags.has(7)) r.skip(2)
        return d.readEffort(r, flags, bit = 8)
    }
}
