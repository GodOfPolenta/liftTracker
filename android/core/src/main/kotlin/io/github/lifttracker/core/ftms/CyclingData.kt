// SPDX-License-Identifier: AGPL-3.0-or-later

@file:Suppress("MagicNumber") // The flag bits and field sizes of the standard.

package io.github.lifttracker.core.ftms

/** The turns of the crank as a sensor counts them; [time] is that of the last turn, in 1/1024 s. */
data class CrankRevolutions(
    val turns: Int,
    val time: Int,
)

private const val WHEEL_BYTES = 6

private fun ByteReader.crank() = CrankRevolutions(u16(), u16())

/** Cycling Power Measurement (2a63). */
data class CyclingPowerMeasurement(
    val powerW: Int,
    val crank: CrankRevolutions?,
) {
    companion object {
        fun parse(value: ByteArray): CyclingPowerMeasurement {
            val r = ByteReader(value)
            val flags = r.u16()
            val power = r.s16()
            if (flags.has(0)) r.skip(1)
            if (flags.has(2)) r.skip(2)
            if (flags.has(4)) r.skip(WHEEL_BYTES)
            return CyclingPowerMeasurement(power, if (flags.has(5)) r.crank() else null)
        }
    }
}

/** CSC Measurement (2a5b); only the crank is read. */
data class CscMeasurement(
    val crank: CrankRevolutions?,
) {
    companion object {
        fun parse(value: ByteArray): CscMeasurement {
            val r = ByteReader(value)
            val flags = r.u8()
            if (flags.has(0)) r.skip(WHEEL_BYTES)
            return CscMeasurement(if (flags.has(1)) r.crank() else null)
        }
    }
}

/** The cadence from the crank counter of one connection. Not thread safe. */
class CrankCadence {
    private var last: CrankRevolutions? = null
    private var turnedMs = 0L
    private var cadence: Double? = null

    /** Pedal turns per minute after [crank], which arrived at [atMs]; null while not known. */
    fun update(
        crank: CrankRevolutions,
        atMs: Long,
    ): Double? {
        val previous = last
        if (previous == null) {
            last = crank
            turnedMs = atMs
            return null
        }
        val turns = (crank.turns - previous.turns) and COUNTER_MASK
        val time = (crank.time - previous.time) and COUNTER_MASK
        if (turns != 0 && time != 0) {
            last = crank
            turnedMs = atMs
            val perMinute = turns * SECONDS_PER_MINUTE * TICKS_PER_SECOND / time
            if (perMinute <= MAX_PER_MINUTE) cadence = perMinute
        } else if (atMs - turnedMs >= HOLD_MS) {
            cadence = 0.0
        }
        return cadence
    }

    companion object {
        const val HOLD_MS = 3_000L
        private const val COUNTER_MASK = 0xFFFF
        private const val SECONDS_PER_MINUTE = 60.0
        private const val TICKS_PER_SECOND = 1024
        private const val MAX_PER_MINUTE = 250.0
    }
}
