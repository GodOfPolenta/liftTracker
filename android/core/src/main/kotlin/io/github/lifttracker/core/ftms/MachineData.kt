// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.ftms

/**
 * One notification of a cardio machine (docs/cardio-machines.md). [parse] reads Treadmill Data
 * (FTMS 1.0, section 4.9); the other kinds have their own parsers. Fields the machine does not
 * send are null. Values are converted to SI units: speeds in m/s, distances in metres,
 * inclination in percent, angles in degrees, energy in kilocalories, times in seconds.
 */
data class MachineData(
    val speedMps: Double? = null,
    val averageSpeedMps: Double? = null,
    val totalDistanceM: Int? = null,
    val inclinationPercent: Double? = null,
    val rampAngleDeg: Double? = null,
    val positiveElevationGainM: Double? = null,
    val negativeElevationGainM: Double? = null,
    val instantaneousPaceKmPerMin: Double? = null,
    val averagePaceKmPerMin: Double? = null,
    val totalEnergyKcal: Int? = null,
    val energyPerHourKcal: Int? = null,
    val energyPerMinuteKcal: Int? = null,
    val heartRateBpm: Int? = null,
    val metabolicEquivalent: Double? = null,
    val elapsedTimeS: Int? = null,
    val remainingTimeS: Int? = null,
    val forceOnBeltN: Int? = null,
    val powerOutputW: Int? = null,
    /** Pedal turns, strokes or steps per minute, by the kind of the machine. */
    val cadencePerMin: Double? = null,
    /** Resistance level, without a unit. */
    val resistanceLevel: Double? = null,
) {
    companion object {
        private const val KMH_TO_MPS = 1 / 3.6
        private const val HUNDREDTHS = 0.01
        private const val TENTHS = 0.1

        // Flag bits. Bit 0 ("More Data") is inverted: the speed is present when it is 0.
        private const val MORE_DATA = 1 shl 0
        private const val AVERAGE_SPEED = 1 shl 1
        private const val TOTAL_DISTANCE = 1 shl 2
        private const val INCLINATION = 1 shl 3
        private const val ELEVATION_GAIN = 1 shl 4
        private const val INSTANTANEOUS_PACE = 1 shl 5
        private const val AVERAGE_PACE = 1 shl 6
        private const val EXPENDED_ENERGY = 1 shl 7
        private const val HEART_RATE = 1 shl 8
        private const val METABOLIC_EQUIVALENT = 1 shl 9
        private const val ELAPSED_TIME = 1 shl 10
        private const val REMAINING_TIME = 1 shl 11
        private const val FORCE_AND_POWER = 1 shl 12

        /** Parses a Treadmill Data value. Throws [MalformedFtmsData] if it is shorter than its flags say. */
        fun parse(value: ByteArray): MachineData {
            val r = ByteReader(value)
            val flags = r.u16()
            return MachineData().readMotion(r, flags).readEffort(r, flags)
        }

        private fun Int.has(bit: Int) = this and bit != 0

        private fun ByteReader.speed() = u16() * HUNDREDTHS * KMH_TO_MPS

        private fun ByteReader.tenths() = u16() * TENTHS

        private fun ByteReader.signedTenths() = s16() * TENTHS

        private fun MachineData.readMotion(
            r: ByteReader,
            flags: Int,
        ): MachineData {
            var d = this
            if (!flags.has(MORE_DATA)) d = d.copy(speedMps = r.speed())
            if (flags.has(AVERAGE_SPEED)) d = d.copy(averageSpeedMps = r.speed())
            if (flags.has(TOTAL_DISTANCE)) d = d.copy(totalDistanceM = r.u24())
            if (flags.has(INCLINATION)) {
                d =
                    d.copy(inclinationPercent = r.signedTenths(), rampAngleDeg = r.signedTenths())
            }
            if (flags.has(ELEVATION_GAIN)) {
                d =
                    d.copy(positiveElevationGainM = r.tenths(), negativeElevationGainM = r.tenths())
            }
            if (flags.has(INSTANTANEOUS_PACE)) d = d.copy(instantaneousPaceKmPerMin = r.u8() * TENTHS)
            if (flags.has(AVERAGE_PACE)) d = d.copy(averagePaceKmPerMin = r.u8() * TENTHS)
            return d
        }

        private fun MachineData.readEffort(
            r: ByteReader,
            flags: Int,
        ): MachineData {
            var d = this
            if (flags.has(EXPENDED_ENERGY)) {
                d = d.copy(totalEnergyKcal = r.u16(), energyPerHourKcal = r.u16(), energyPerMinuteKcal = r.u8())
            }
            if (flags.has(HEART_RATE)) d = d.copy(heartRateBpm = r.u8())
            if (flags.has(METABOLIC_EQUIVALENT)) d = d.copy(metabolicEquivalent = r.u8() * TENTHS)
            if (flags.has(ELAPSED_TIME)) d = d.copy(elapsedTimeS = r.u16())
            if (flags.has(REMAINING_TIME)) d = d.copy(remainingTimeS = r.u16())
            if (flags.has(FORCE_AND_POWER)) d = d.copy(forceOnBeltN = r.s16(), powerOutputW = r.s16())
            return d
        }
    }
}
