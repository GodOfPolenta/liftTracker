// SPDX-License-Identifier: AGPL-3.0-or-later

@file:Suppress("MagicNumber") // The flag bits and field sizes of the standard.

package io.github.lifttracker.core.ftms

// Fields that several data characteristics share.

internal const val KMH_TO_MPS = 1 / 3.6
private const val HUNDREDTHS = 0.01

/** A bit of the flags. */
internal fun Int.has(bit: Int) = this and (1 shl bit) != 0

internal fun ByteReader.speedMps() = u16() * HUNDREDTHS * KMH_TO_MPS

internal fun ByteReader.skip(bytes: Int) = repeat(bytes) { u8() }

internal data class Energy(
    val totalKcal: Int,
    val perHourKcal: Int,
    val perMinuteKcal: Int,
)

internal fun ByteReader.energy() = Energy(u16(), u16(), u8())

internal fun MachineData.with(energy: Energy) =
    copy(
        totalEnergyKcal = energy.totalKcal,
        energyPerHourKcal = energy.perHourKcal,
        energyPerMinuteKcal = energy.perMinuteKcal,
    )

private const val MET_UNIT = 0.1

/** Energy, heart rate, metabolic equivalent and times, announced by consecutive bits from [bit] on. */
internal fun MachineData.readEffort(
    r: ByteReader,
    flags: Int,
    bit: Int,
): MachineData {
    var d = this
    if (flags.has(bit)) d = d.with(r.energy())
    if (flags.has(bit + 1)) d = d.copy(heartRateBpm = r.u8())
    if (flags.has(bit + 2)) d = d.copy(metabolicEquivalent = r.u8() * MET_UNIT)
    if (flags.has(bit + 3)) d = d.copy(elapsedTimeS = r.u16())
    if (flags.has(bit + 4)) d = d.copy(remainingTimeS = r.u16())
    return d
}

/**
 * Whether the resistance is one byte and not two: the value is exactly as long as with one byte.
 * [sizes] are the bytes each flag bit announces, with one for the resistance; bit 0 announces
 * its fields when it is 0.
 */
internal fun hasByteResistance(
    length: Int,
    flags: Int,
    flagBytes: Int,
    sizes: IntArray,
): Boolean = length == flagBytes + sizes.indices.sumOf { if (flags.has(it) != (it == 0)) sizes[it] else 0 }
