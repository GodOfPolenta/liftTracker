// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.cardio

import io.github.lifttracker.core.ftms.MachineData
import io.github.lifttracker.core.ftms.MachineKind
import io.github.lifttracker.core.heartrate.HeartSource
import kotlin.math.abs
import kotlin.math.roundToLong

/** What the machine reported at [atMs] milliseconds after the start of the session. */
data class MachineReading(
    val atMs: Long,
    val speedMps: Double? = null,
    val inclinePercent: Double? = null,
    val totalDistanceM: Int? = null,
    val heartRateBpm: Int? = null,
    val totalEnergyKcal: Int? = null,
    val cadencePerMin: Double? = null,
    val powerW: Int? = null,
    val resistance: Double? = null,
) {
    val isEmpty: Boolean
        get() =
            speedMps == null &&
                inclinePercent == null &&
                totalDistanceM == null &&
                heartRateBpm == null &&
                totalEnergyKcal == null &&
                cadencePerMin == null &&
                powerW == null &&
                resistance == null

    companion object {
        // Values FTMS uses for "not available", and a heart rate of 0 for "no contact".
        private const val NO_DISTANCE = 0xFFFFFF
        private const val NO_ENERGY = 0xFFFF
        private const val NO_HEART_RATE = 0xFF
        private const val MAX_INCLINE_PERCENT = 100.0

        fun of(
            atMs: Long,
            data: MachineData,
        ) = MachineReading(
            atMs = atMs,
            speedMps = data.speedMps,
            inclinePercent = data.inclinationPercent?.takeIf { abs(it) <= MAX_INCLINE_PERCENT },
            totalDistanceM = data.totalDistanceM?.takeIf { it != NO_DISTANCE },
            heartRateBpm = data.heartRateBpm?.takeIf { it > 0 && it != NO_HEART_RATE },
            totalEnergyKcal = data.totalEnergyKcal?.takeIf { it != NO_ENERGY },
            cadencePerMin = data.cadencePerMin,
            powerW = data.powerOutputW,
            resistance = data.resistanceLevel,
        )
    }
}

/**
 * Follows a counter of the machine from its first value. A value lower than the previous one
 * means the machine started counting again from zero.
 */
private class Counter {
    private var last: Int? = null
    var total: Int? = null
        private set

    fun add(value: Int) {
        val previous = last
        total = (total ?: 0) +
            if (previous == null) {
                0
            } else if (value >= previous) {
                value - previous
            } else {
                value
            }
        last = value
    }
}

private class Mean {
    private var sum = 0.0
    private var count = 0

    fun add(value: Number?) {
        if (value == null) return
        sum += value.toDouble()
        count++
    }

    val value: Double? get() = if (count == 0) null else sum / count
}

private class Window(
    val index: Long,
) {
    val speed = Mean()
    val incline = Mean()
    val heartRate = Mean()
    val cadence = Mean()
    val power = Mean()
    val resistance = Mean()
    var machineDistanceM: Int? = null

    /** Integrated from the speed up to the last reading of the window. */
    var integratedM = 0.0
}

/** Something the recorder was given, kept so that a session can be cut at an earlier end. */
private sealed interface Entry {
    val atMs: Long

    data class Machine(
        val reading: MachineReading,
    ) : Entry {
        override val atMs get() = reading.atMs
    }

    data class Heart(
        override val atMs: Long,
        val bpm: Int,
        val source: HeartSource,
    ) : Entry
}

/**
 * Turns readings into the sample rows and the summary of a cardio session. Readings must come
 * in time order. Not thread safe.
 */
class CardioRecorder(
    private val kind: MachineKind = MachineKind.TREADMILL,
) {
    private val entries = mutableListOf<Entry>()
    private val heartReadings = mutableMapOf<HeartSource, Int>()
    private val windows = mutableListOf<Window>()
    private val distance = Counter()
    private val energy = Counter()
    private var integratedM = 0.0
    private var lastSpeed: Pair<Long, Double>? = null

    /** The source that gave most of the heart rate readings, null without any. */
    val heartSource: HeartSource?
        get() = HeartSource.entries.filter { it in heartReadings }.maxByOrNull { heartReadings.getValue(it) }

    /** Time of the last reading of the machine, null before the first one. */
    var lastReadingMs: Long? = null
        private set

    /** Metres since the start: the machine's count, else integrated from the speed. */
    val distanceM: Double?
        get() = distance.total?.toDouble() ?: integratedM.takeIf { lastSpeed != null }

    /** A heart rate inside [reading] counts as the machine's own. */
    fun add(given: MachineReading) {
        // A treadmill session has no cadence, power or resistance (docs/data-model.md).
        val reading =
            if (kind == MachineKind.TREADMILL) {
                given.copy(cadencePerMin = null, powerW = null, resistance = null)
            } else {
                given
            }
        if (reading.isEmpty) return
        keep(Entry.Machine(reading))
        reading.heartRateBpm?.let { countHeart(HeartSource.MACHINE) }
        lastReadingMs = maxOf(reading.atMs, lastReadingMs ?: 0)
        reading.totalEnergyKcal?.let(energy::add)
        reading.totalDistanceM?.let(distance::add)
        integrate(reading)
        val window = windowFor(reading.atMs) ?: return
        window.speed.add(reading.speedMps)
        window.incline.add(reading.inclinePercent)
        window.heartRate.add(reading.heartRateBpm)
        window.cadence.add(reading.cadencePerMin)
        window.power.add(reading.powerW)
        window.resistance.add(reading.resistance)
        if (reading.totalDistanceM != null) window.machineDistanceM = distance.total
        window.integratedM = integratedM
    }

    /** A heart rate from outside the treadmill data; it does not move [lastReadingMs]. */
    fun addHeartRate(
        atMs: Long,
        bpm: Int,
        source: HeartSource,
    ) {
        keep(Entry.Heart(atMs, bpm, source))
        val window = windowFor(atMs) ?: return
        window.heartRate.add(bpm)
        countHeart(source)
    }

    /** The same session ending at [endMs]: what came later is left out of rows and totals. */
    fun upTo(endMs: Long): CardioRecorder {
        val cut = CardioRecorder(kind)
        entries.filter { it.atMs <= endMs }.forEach {
            when (it) {
                is Entry.Machine -> cut.add(it.reading)
                is Entry.Heart -> cut.addHeartRate(it.atMs, it.bpm, it.source)
            }
        }
        return cut
    }

    private fun keep(entry: Entry) {
        if (entries.size < MAX_ENTRIES) entries.add(entry)
    }

    private fun countHeart(source: HeartSource) {
        heartReadings[source] = (heartReadings[source] ?: 0) + 1
    }

    fun samples(): List<CardioSample> =
        windows.map {
            CardioSample(
                tS = (it.index * WINDOW_S).toInt(),
                speedMps = it.speed.value?.round(SPEED_DECIMALS),
                inclinePercent = it.incline.value?.round(ONE_DECIMAL),
                distanceM = it.machineDistanceM?.toDouble(),
                hrBpm = it.heartRate.value?.round(ONE_DECIMAL),
                cadencePerMin = it.cadence.value?.round(ONE_DECIMAL),
                powerW = it.power.value?.round(ONE_DECIMAL),
                resistance = it.resistance.value?.round(ONE_DECIMAL),
            )
        }

    /** Computed from the sample rows; only the distance total and the energy come from the counters. */
    fun summary(durationS: Long): CardioSummary {
        val rows = samples()
        val speeds = rows.mapNotNull { it.speedMps }
        val inclines = rows.mapNotNull { it.inclinePercent }
        val heartRates = rows.mapNotNull { it.hrBpm }
        val powers = rows.mapNotNull { it.powerW }
        return CardioSummary(
            durationS = durationS,
            distanceM = distanceM?.round(ONE_DECIMAL),
            // Over moving time only.
            avgSpeedMps = speeds.filter { it > 0 }.meanOrNull()?.round(SPEED_DECIMALS),
            maxSpeedMps = speeds.maxOrNull(),
            avgInclinePercent = inclines.meanOrNull()?.round(ONE_DECIMAL),
            elevationGainM = elevationGain(rows)?.round(ONE_DECIMAL),
            avgHrBpm = heartRates.meanOrNull()?.round(ONE_DECIMAL),
            maxHrBpm = heartRates.maxOrNull(),
            energyKcal = energy.total,
            avgCadencePerMin =
                rows
                    .mapNotNull { it.cadencePerMin }
                    .filter { it > 0 }
                    .meanOrNull()
                    ?.round(ONE_DECIMAL),
            avgPowerW = powers.meanOrNull()?.round(ONE_DECIMAL),
            maxPowerW = powers.maxOrNull(),
        )
    }

    private fun elevationGain(rows: List<CardioSample>): Double? {
        if (distanceM == null || rows.all { it.inclinePercent == null }) return null
        val fromMachine = distance.total != null
        var previous = 0.0
        var gain = 0.0
        rows.forEachIndexed { i, row ->
            val travelled = if (fromMachine) row.distanceM ?: previous else windows[i].integratedM
            val incline = row.inclinePercent ?: 0.0
            if (incline > 0) gain += (travelled - previous) * incline / PERCENT
            previous = travelled
        }
        return gain
    }

    private fun integrate(reading: MachineReading) {
        val speed = reading.speedMps ?: return
        lastSpeed?.let { (atMs, previous) ->
            // Nothing is assumed about a gap longer than this (a dropped link).
            val elapsed = (reading.atMs - atMs).coerceIn(0, MAX_GAP_MS)
            integratedM += previous * elapsed / MS_PER_S
        }
        lastSpeed = reading.atMs to speed
    }

    private fun windowFor(atMs: Long): Window? {
        val index = atMs.coerceAtLeast(0) / (WINDOW_S * MS_PER_S)
        val current = windows.lastOrNull()
        return when {
            current != null && index <= current.index -> current
            windows.size >= MAX_ROWS -> null
            else -> Window(index).also(windows::add)
        }
    }

    companion object {
        const val WINDOW_S = 5L
        const val MAX_ROWS = 20_000
        private const val MAX_ENTRIES = 250_000
        private const val MS_PER_S = 1000L
        private const val MAX_GAP_MS = 10_000L
        private const val PERCENT = 100.0
        private const val SPEED_DECIMALS = 3
        private const val ONE_DECIMAL = 1
    }
}

private fun List<Double>.meanOrNull(): Double? = if (isEmpty()) null else average()

private fun Double.round(decimals: Int): Double {
    var factor = 1
    repeat(decimals) { factor *= DECIMAL_BASE }
    return (this * factor).roundToLong().toDouble() / factor
}

private const val DECIMAL_BASE = 10
