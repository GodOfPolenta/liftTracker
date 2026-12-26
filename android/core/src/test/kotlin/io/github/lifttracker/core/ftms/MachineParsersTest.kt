// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.ftms

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

private fun bytes(vararg values: Int) = ByteArray(values.size) { values[it].toByte() }

private fun u16(value: Int) = bytes(value and 0xFF, value shr 8 and 0xFF)

private fun u24(value: Int) = u16(value and 0xFFFF) + bytes(value shr 16)

private fun join(vararg parts: ByteArray) = parts.fold(ByteArray(0)) { all, part -> all + part }

private const val KMH_36 = 3600

// Energy 100 kcal, 500 per hour, 8 per minute; 140 bpm; 7.5 MET; 60 s elapsed, 120 s left.
private val EFFORT = join(u16(100), u16(500), bytes(8, 140, 75), u16(60), u16(120))

private val EFFORT_DATA =
    MachineData(
        totalEnergyKcal = 100,
        energyPerHourKcal = 500,
        energyPerMinuteKcal = 8,
        heartRateBpm = 140,
        metabolicEquivalent = 7.5,
        elapsedTimeS = 60,
        remainingTimeS = 120,
    )

private fun MachineData.withEffort() =
    copy(
        totalEnergyKcal = EFFORT_DATA.totalEnergyKcal,
        energyPerHourKcal = EFFORT_DATA.energyPerHourKcal,
        energyPerMinuteKcal = EFFORT_DATA.energyPerMinuteKcal,
        heartRateBpm = EFFORT_DATA.heartRateBpm,
        metabolicEquivalent = 75 * 0.1,
        elapsedTimeS = EFFORT_DATA.elapsedTimeS,
        remainingTimeS = EFFORT_DATA.remainingTimeS,
    )

@Suppress("TooManyFunctions")
class MachineParsersTest {
    private fun assertShort(
        parse: (ByteArray) -> Any,
        value: ByteArray,
    ) {
        assertThrows(MalformedFtmsData::class.java) { parse(value.copyOf(value.size - 1)) }
    }

    @Test
    fun `a bike message with every field, with both resistance sizes`() {
        fun message(resistance: ByteArray) =
            join(
                u16(0x1FFE),
                u16(KMH_36),
                u16(KMH_36),
                u16(161),
                u16(150),
                u24(70000),
                resistance,
                u16(210),
                u16(200),
                EFFORT,
            )
        val expected =
            MachineData(
                speedMps = KMH_36 * 0.01 * (1 / 3.6),
                averageSpeedMps = KMH_36 * 0.01 * (1 / 3.6),
                cadencePerMin = 80.5,
                totalDistanceM = 70000,
                resistanceLevel = 12.0,
                powerOutputW = 210,
            ).withEffort()

        assertEquals(expected, BikeData.parse(message(u16(12))))
        assertEquals(expected, BikeData.parse(message(bytes(12))))
        assertEquals(expected, BikeData.parse(message(u16(12)) + bytes(0, 0, 0)))
        assertShort(BikeData::parse, message(bytes(12)))
    }

    @Test
    fun `a bike message with only the speed, and with nothing`() {
        assertEquals(MachineData(speedMps = KMH_36 * 0.01 * (1 / 3.6)), BikeData.parse(join(u16(0), u16(KMH_36))))
        assertEquals(MachineData(), BikeData.parse(u16(1)))
        assertShort(BikeData::parse, join(u16(0), u16(KMH_36)))
    }

    @Test
    fun `an elliptical has 24 flag bits and both resistance sizes`() {
        fun message(resistance: ByteArray) =
            join(
                u24(0xFFFE),
                u16(KMH_36),
                u16(KMH_36),
                u24(1000),
                u16(120),
                u16(110),
                u16(300),
                u16(20),
                u16(5),
                u16(35),
                u16(-10 and 0xFFFF),
                resistance,
                u16(150),
                u16(140),
                EFFORT,
            )
        val expected =
            MachineData(
                speedMps = KMH_36 * 0.01 * (1 / 3.6),
                averageSpeedMps = KMH_36 * 0.01 * (1 / 3.6),
                totalDistanceM = 1000,
                cadencePerMin = 120.0,
                positiveElevationGainM = 20.0,
                negativeElevationGainM = 5.0,
                inclinationPercent = 35 * 0.1,
                rampAngleDeg = -10 * 0.1,
                resistanceLevel = 8.0,
                powerOutputW = 150,
            ).withEffort()

        // Two bytes are in tenths, one byte is taken as it is.
        assertEquals(expected, EllipticalData.parse(message(u16(80))))
        assertEquals(expected, EllipticalData.parse(message(bytes(8))))
        assertShort(EllipticalData::parse, message(bytes(8)))
        assertEquals(MachineData(), EllipticalData.parse(u24(1)))
        // Bit 15 is only the direction.
        assertEquals(MachineData(), EllipticalData.parse(u24(0x8001)))
    }

    @Test
    fun `a rower message with every field, the pace as a speed`() {
        fun message(resistance: ByteArray) =
            join(
                u16(0x1FFE),
                bytes(52),
                u16(300),
                bytes(50),
                u24(2000),
                u16(125),
                u16(130),
                u16(180),
                u16(170),
                resistance,
                EFFORT,
            )
        val expected =
            MachineData(
                cadencePerMin = 26.0,
                totalDistanceM = 2000,
                speedMps = 4.0,
                averageSpeedMps = 500.0 / 130,
                powerOutputW = 180,
                resistanceLevel = 6.0,
            ).withEffort()

        assertEquals(expected, RowerData.parse(message(u16(6))))
        assertEquals(expected, RowerData.parse(message(bytes(6))))
        assertShort(RowerData::parse, message(bytes(6)))
    }

    @Test
    fun `a rower that stands has a speed of 0`() {
        assertEquals(MachineData(speedMps = 0.0), RowerData.parse(join(u16(0x09), u16(0))))
        assertEquals(MachineData(speedMps = 0.0), RowerData.parse(join(u16(0x09), u16(0xFFFF))))
        assertShort(RowerData::parse, join(u16(0x09), u16(125)))
    }

    @Test
    fun `step and stair climbers`() {
        val step = join(u16(0x01FE), u16(3), u16(60), u16(62), u16(58), u16(9), EFFORT)
        assertEquals(
            MachineData(cadencePerMin = 62.0, positiveElevationGainM = 9.0).withEffort(),
            StepClimberData.parse(step),
        )
        assertEquals(MachineData(), StepClimberData.parse(join(u16(0), u16(3), u16(60))))
        assertEquals(MachineData(), StepClimberData.parse(u16(1)))
        assertShort(StepClimberData::parse, step)

        val stair = join(u16(0x03FE), u16(3), u16(62), u16(58), u16(9), u16(40), EFFORT)
        assertEquals(
            MachineData(cadencePerMin = 62.0, positiveElevationGainM = 9.0).withEffort(),
            StairClimberData.parse(stair),
        )
        assertEquals(MachineData(), StairClimberData.parse(join(u16(0), u16(3))))
        assertEquals(MachineData(), StairClimberData.parse(u16(1)))
        assertShort(StairClimberData::parse, stair)
    }

    @Test
    fun `the advertised type is read from either byte`() {
        assertEquals(listOf(MachineKind.BIKE), FtmsDataCharacteristic.advertisedKinds(bytes(1, 0x20, 0)))
        assertEquals(listOf(MachineKind.BIKE), FtmsDataCharacteristic.advertisedKinds(bytes(1, 0, 0x20)))
        assertEquals(listOf(MachineKind.ROWER), FtmsDataCharacteristic.advertisedKinds(bytes(1, 0x10)))
        assertEquals(listOf(MachineKind.CLIMBER), FtmsDataCharacteristic.advertisedKinds(bytes(1, 0x04, 0)))
        assertEquals(listOf(MachineKind.CLIMBER), FtmsDataCharacteristic.advertisedKinds(bytes(1, 0x08, 0)))
        assertEquals(
            listOf(MachineKind.ELLIPTICAL, MachineKind.BIKE),
            FtmsDataCharacteristic.advertisedKinds(bytes(1, 0x22, 0)),
        )
        assertEquals(emptyList<MachineKind>(), FtmsDataCharacteristic.advertisedKinds(bytes(1)))
        assertEquals(emptyList<MachineKind>(), FtmsDataCharacteristic.advertisedKinds(null))
    }

    @Test
    fun `the advertised kind decides, else the order with the bike last`() {
        val both = setOf(Ftms.INDOOR_BIKE_DATA, Ftms.ROWER_DATA)
        assertEquals(FtmsDataCharacteristic.ROWER, FtmsDataCharacteristic.choose(emptyList(), both))
        assertEquals(FtmsDataCharacteristic.BIKE, FtmsDataCharacteristic.choose(listOf(MachineKind.BIKE), both))
        // Advertised, but without its characteristic.
        assertEquals(FtmsDataCharacteristic.ROWER, FtmsDataCharacteristic.choose(listOf(MachineKind.ELLIPTICAL), both))
        assertEquals(
            FtmsDataCharacteristic.STAIR_CLIMBER,
            FtmsDataCharacteristic.choose(listOf(MachineKind.CLIMBER), both + Ftms.STAIR_CLIMBER_DATA),
        )
        assertNull(FtmsDataCharacteristic.choose(listOf(MachineKind.BIKE), emptySet()))
    }

    @Test
    fun `the resistance range and one press`() {
        val sixteen = ResistanceRange.parse(join(u16(10), u16(160), u16(10)))
        assertEquals(ResistanceRange(1.0, 16.0, 1.0), sixteen)
        assertEquals(true, sixteen.isUsable)
        assertEquals(false, ResistanceRange(1.0, 1.0, 1.0).isUsable)
        assertEquals(false, ResistanceRange(1.0, 16.0, 0.0).isUsable)
        assertThrows(MalformedFtmsData::class.java) { ResistanceRange.parse(bytes(10, 0, 160, 0, 10)) }

        assertEquals(5.0, nextLevel(sixteen, reported = 4.0, lastAccepted = 9.0, up = true))
        assertEquals(8.0, nextLevel(sixteen, reported = null, lastAccepted = 9.0, up = false))
        assertEquals(1.0, nextLevel(sixteen, reported = null, lastAccepted = null, up = true))
        assertEquals(16.0, nextLevel(sixteen, reported = 16.0, lastAccepted = null, up = true))
        assertEquals(1.0, nextLevel(sixteen, reported = 1.0, lastAccepted = null, up = false))
        val hundred = ResistanceRange(0.0, 100.0, 1.0)
        assertEquals(45.0, nextLevel(hundred, reported = 40.0, lastAccepted = null, up = true))
        // A twentieth of 70 is 3.5: down to a multiple of the machine's step.
        assertEquals(12.0, nextLevel(ResistanceRange(0.0, 70.0, 2.0), 10.0, null, up = true))
        assertEquals(2.0, nextLevel(ResistanceRange(0.0, 10.0, 0.5), 1.0, null, up = true))
    }

    @Test
    fun `a level reported ten times too high`() {
        val range = ResistanceRange(1.0, 16.0, 1.0)
        assertEquals(8.0, scaledLevel(80.0, range))
        assertEquals(16.0, scaledLevel(16.0, range))
        assertEquals(500.0, scaledLevel(500.0, range))
        assertEquals(80.0, scaledLevel(80.0, null))
    }

    @Test
    fun `the resistance command`() {
        assertArrayEquals(bytes(0x04, 0x50, 0x00), ControlPoint.setTargetResistance(8.0))
        assertArrayEquals(bytes(0x04, 0xF6, 0xFF), ControlPoint.setTargetResistance(-1.0))
    }

    @Test
    fun `cycling power with and without the crank`() {
        val all = join(u16(0x35), u16(250), bytes(1), u16(2), u24(3), u24(4), u16(500), u16(2048))
        assertEquals(CyclingPowerMeasurement(250, CrankRevolutions(500, 2048)), CyclingPowerMeasurement.parse(all))
        assertEquals(CyclingPowerMeasurement(-5, null), CyclingPowerMeasurement.parse(join(u16(0), u16(0xFFFB))))
        assertShort(CyclingPowerMeasurement::parse, all)
    }

    @Test
    fun `cycling speed and cadence`() {
        val all = join(bytes(3), u24(1), u24(2), u16(500), u16(2048))
        assertEquals(CscMeasurement(CrankRevolutions(500, 2048)), CscMeasurement.parse(all))
        assertEquals(CscMeasurement(null), CscMeasurement.parse(join(bytes(1), u24(1), u24(2))))
        assertShort(CscMeasurement::parse, all)
    }

    @Test
    fun `cadence from the counters, held for 3 seconds and then 0`() {
        val crank = CrankCadence()
        assertNull(crank.update(CrankRevolutions(10, 1000), 0))
        assertEquals(60.0, crank.update(CrankRevolutions(11, 2024), 1000))
        assertEquals(60.0, crank.update(CrankRevolutions(11, 2024), 3999))
        assertEquals(0.0, crank.update(CrankRevolutions(11, 2024), 4000))
        assertEquals(120.0, crank.update(CrankRevolutions(13, 3048), 5000))
        // Faster than anyone pedals: dropped.
        assertEquals(120.0, crank.update(CrankRevolutions(23, 3148), 6000))
    }

    @Test
    fun `the crank counters wrap`() {
        val crank = CrankCadence()
        crank.update(CrankRevolutions(65535, 65000), 0)
        assertEquals(90.0, crank.update(CrankRevolutions(2, (65000 + 2048) % 65536), 2000))
    }
}
