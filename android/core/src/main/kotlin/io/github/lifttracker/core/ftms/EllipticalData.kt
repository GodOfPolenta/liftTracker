// SPDX-License-Identifier: AGPL-3.0-or-later

@file:Suppress("MagicNumber") // The flag bits and field sizes of the standard.

package io.github.lifttracker.core.ftms

/** Cross Trainer Data (2ace); its flags are 24 bit. */
object EllipticalData {
    private const val TENTHS = 0.1
    private const val FLAG_BYTES = 3

    // Bytes announced by each flag bit, with a resistance of one byte.
    private val SIZES = intArrayOf(2, 2, 3, 4, 2, 4, 4, 1, 2, 2, 5, 1, 1, 2, 2)

    fun parse(value: ByteArray): MachineData {
        val r = ByteReader(value)
        val flags = r.u24()
        val byteResistance = hasByteResistance(value.size, flags, FLAG_BYTES, SIZES)
        var d = MachineData()
        if (!flags.has(0)) d = d.copy(speedMps = r.speedMps())
        if (flags.has(1)) d = d.copy(averageSpeedMps = r.speedMps())
        if (flags.has(2)) d = d.copy(totalDistanceM = r.u24())
        if (flags.has(3)) {
            d = d.copy(cadencePerMin = r.u16().toDouble())
            r.skip(2)
        }
        if (flags.has(4)) r.skip(2)
        if (flags.has(5)) {
            d = d.copy(positiveElevationGainM = r.u16().toDouble(), negativeElevationGainM = r.u16().toDouble())
        }
        if (flags.has(6)) d = d.copy(inclinationPercent = r.s16() * TENTHS, rampAngleDeg = r.s16() * TENTHS)
        if (flags.has(7)) d = d.copy(resistanceLevel = if (byteResistance) r.u8().toDouble() else r.s16() * TENTHS)
        if (flags.has(8)) d = d.copy(powerOutputW = r.s16())
        if (flags.has(9)) r.skip(2)
        return d.readEffort(r, flags, bit = 10)
    }
}
