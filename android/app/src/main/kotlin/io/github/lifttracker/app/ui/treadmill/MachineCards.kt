// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.treadmill

import android.text.format.DateUtils
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import io.github.lifttracker.app.R
import io.github.lifttracker.app.treadmill.CommandResult
import io.github.lifttracker.app.treadmill.ResistanceState
import io.github.lifttracker.app.treadmill.TreadmillPhase
import io.github.lifttracker.app.treadmill.TreadmillState
import io.github.lifttracker.app.units.UnitSystem
import io.github.lifttracker.core.cardio.CardioSummary
import io.github.lifttracker.core.ftms.MachineKind
import io.github.lifttracker.core.heartrate.HeartSource
import kotlin.math.roundToInt

private const val PACE_METRES = 500.0

private data class Tile(
    val label: Int,
    val value: String,
    val note: String? = null,
)

/** The values and the resistance of a machine other than a treadmill. */
internal fun LazyListScope.machineCards(
    state: TreadmillState,
    kind: MachineKind,
    units: UnitSystem,
    onResistance: (up: Boolean) -> Unit,
) {
    item { MachineLiveCard(state, kind, units) }
    val resistance = state.resistance
    if (resistance.range == null && resistance.failure != CommandResult.NOT_SUPPORTED) return
    item { ResistanceCard(resistance, state.live.resistanceLevel, onResistance) }
}

/** Only what the machine has sent on this connection; the time while recording. */
@Composable
private fun MachineLiveCard(
    state: TreadmillState,
    kind: MachineKind,
    units: UnitSystem,
) {
    val now = rememberNow(state.startedElapsedMs)
    val time =
        state.startedElapsedMs?.takeIf { state.phase == TreadmillPhase.RECORDING }?.let {
            Tile(R.string.treadmill_time, duration((now - it).coerceAtLeast(0) / 1000))
        }
    val tiles = liveTiles(state, kind, units)
    if (time == null && tiles.isEmpty()) return
    ValueCard {
        time?.let { BigValue(it.label, it.value) }
        tiles.chunked(2).forEach { row ->
            Row(modifier = Modifier.fillMaxWidth()) {
                row.forEach { BigValue(it.label, it.value, Modifier.weight(1f), it.note) }
                if (row.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun liveTiles(
    state: TreadmillState,
    kind: MachineKind,
    units: UnitSystem,
): List<Tile> {
    val live = state.live
    val tiles = mutableListOf<Tile>()
    if (live.heartSeen) {
        tiles +=
            Tile(
                R.string.treadmill_hr,
                format(R.string.treadmill_bpm, live.heartRateBpm?.toDouble(), decimals = 0),
                live.heartSource?.let {
                    stringResource(
                        if (it == HeartSource.MACHINE) {
                            R.string.machine_source
                        } else {
                            sourceName(it)
                        },
                    )
                },
            )
    }
    live.cadencePerMin?.let {
        tiles += Tile(cadenceLabel(kind), format(R.string.machine_per_min, it, decimals = 0))
    }
    live.powerW?.let {
        tiles += Tile(R.string.machine_power, format(R.string.machine_watts, it.toDouble(), decimals = 0))
    }
    live.speedMps?.let {
        tiles +=
            if (kind == MachineKind.ROWER) {
                Tile(R.string.machine_pace, pace(it))
            } else {
                Tile(R.string.treadmill_speed_label, format(units.speedText, units.speed(it)))
            }
    }
    live.distanceM?.let {
        tiles += Tile(R.string.treadmill_dist, format(units.distanceText, units.distance(it), decimals = 2))
    }
    live.resistanceLevel?.let { tiles += Tile(R.string.machine_resistance, level(it)) }
    return tiles
}

private fun cadenceLabel(kind: MachineKind) =
    when (kind) {
        MachineKind.ROWER -> R.string.machine_cadence_rower
        MachineKind.ELLIPTICAL, MachineKind.CLIMBER -> R.string.machine_cadence_steps
        MachineKind.BIKE, MachineKind.TREADMILL -> R.string.machine_cadence_bike
    }

/** Time per 500 m, as m:ss; "-" when standing. */
private fun pace(speedMps: Double): String =
    if (speedMps > 0) DateUtils.formatElapsedTime((PACE_METRES / speedMps).roundToInt().toLong()) else "-"

private fun level(value: Double) = number(value, if (value % 1.0 == 0.0) 0 else 1)

@Composable
private fun ResistanceCard(
    resistance: ResistanceState,
    reported: Double?,
    onChange: (up: Boolean) -> Unit,
) {
    ValueCard {
        Text(stringResource(R.string.machine_resistance), style = MaterialTheme.typography.titleMedium)
        if (resistance.range != null) {
            Stepper(
                label = stringResource(R.string.machine_level),
                value = reported?.let(::level) ?: "-",
                onMinus = { onChange(false) },
                onPlus = { onChange(true) },
                enabled = !resistance.busy,
            )
        }
        val failure =
            when (resistance.failure) {
                CommandResult.NOT_SUPPORTED -> R.string.machine_resistance_unsupported
                CommandResult.REFUSED -> R.string.machine_resistance_refused
                CommandResult.NO_ANSWER -> R.string.machine_resistance_no_answer
                CommandResult.ACCEPTED, null -> null
            }
        failure?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error) }
    }
}

/** The summary of a session on a machine other than a treadmill: only what was recorded. */
@Composable
internal fun MachineSummary(
    s: CardioSummary,
    kind: MachineKind,
    units: UnitSystem,
) {
    Value(R.string.treadmill_time, duration(s.durationS))
    s.distanceM?.let { Value(R.string.treadmill_dist, units.distanceText, units.distance(it), decimals = 2) }
    if (kind == MachineKind.ROWER) {
        s.avgSpeedMps?.let { Value(R.string.machine_avg_pace, pace(it)) }
        s.maxSpeedMps?.let { Value(R.string.machine_best_pace, pace(it)) }
    } else {
        s.avgSpeedMps?.let { Value(R.string.treadmill_avg_speed, units.speedText, units.speed(it)) }
        s.maxSpeedMps?.let { Value(R.string.treadmill_max_speed, units.speedText, units.speed(it)) }
    }
    s.avgCadencePerMin?.let { Value(R.string.machine_avg_cadence, R.string.machine_per_min, it, decimals = 0) }
    s.avgPowerW?.let { Value(R.string.machine_avg_power, R.string.machine_watts, it, decimals = 0) }
    s.maxPowerW?.let { Value(R.string.machine_max_power, R.string.machine_watts, it, decimals = 0) }
    s.avgHrBpm?.let { Value(R.string.treadmill_avg_hr, R.string.treadmill_bpm, it, decimals = 0) }
    s.maxHrBpm?.let { Value(R.string.treadmill_max_hr, R.string.treadmill_bpm, it, decimals = 0) }
    s.energyKcal?.let { Value(R.string.treadmill_energy_label, R.string.treadmill_kcal, it.toDouble(), decimals = 0) }
}
