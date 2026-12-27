// SPDX-License-Identifier: AGPL-3.0-or-later

@file:Suppress("MagicNumber") // The flag bits and field sizes of the standard.

package io.github.lifttracker.core.ftms

/** Step Climber Data (2acf). */
object StepClimberData {
    fun parse(value: ByteArray): MachineData {
        val r = ByteReader(value)
        val flags = r.u16()
        var d = MachineData()
        // Floors and step count.
        if (!flags.has(0)) r.skip(4)
        if (flags.has(1)) d = d.copy(cadencePerMin = r.u16().toDouble())
        if (flags.has(2)) r.skip(2)
        if (flags.has(3)) d = d.copy(positiveElevationGainM = r.u16().toDouble())
        return d.readEffort(r, flags, bit = 4)
    }
}

/** Stair Climber Data (2ad0). */
object StairClimberData {
    fun parse(value: ByteArray): MachineData {
        val r = ByteReader(value)
        val flags = r.u16()
        var d = MachineData()
        // Floors.
        if (!flags.has(0)) r.skip(2)
        if (flags.has(1)) d = d.copy(cadencePerMin = r.u16().toDouble())
        if (flags.has(2)) r.skip(2)
        if (flags.has(3)) d = d.copy(positiveElevationGainM = r.u16().toDouble())
        // Stride count.
        if (flags.has(4)) r.skip(2)
        return d.readEffort(r, flags, bit = 5)
    }
}
