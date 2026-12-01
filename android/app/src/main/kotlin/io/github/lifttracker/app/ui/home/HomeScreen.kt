// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.FiberManualRecord
import androidx.compose.material.icons.filled.FitnessCenter
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.SensorsOff
import androidx.compose.material.icons.filled.Timer
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.github.lifttracker.app.R
import io.github.lifttracker.app.db.WorkoutSummary
import io.github.lifttracker.app.sensor.SessionPhase
import io.github.lifttracker.app.sensor.SessionState
import io.github.lifttracker.app.ui.components.Avatar
import io.github.lifttracker.app.ui.components.SectionTitle
import io.github.lifttracker.app.ui.components.StatCard
import io.github.lifttracker.app.ui.components.StatusChip
import io.github.lifttracker.app.ui.components.StatusTone
import io.github.lifttracker.app.ui.components.UploadStatusChip
import io.github.lifttracker.app.ui.components.elapsedSeconds
import io.github.lifttracker.app.ui.components.formatElapsed
import io.github.lifttracker.app.ui.components.rememberTicker
import io.github.lifttracker.app.ui.theme.tabular
import io.github.lifttracker.app.ui.workout.WorkoutUiState
import io.github.lifttracker.core.model.User
import io.github.lifttracker.core.sync.UploadState
import java.text.DateFormat
import java.time.Instant
import java.time.ZoneId
import java.util.Date

private const val RELATIVE_DAYS_LIMIT = 7L
private const val HERO_BLEND = 0.6f

@Composable
fun HomeScreen(
    user: User,
    state: WorkoutUiState,
    sensor: SessionState,
    onOpenProfiles: () -> Unit,
    onStartWorkout: () -> Unit,
    onResumeWorkout: () -> Unit,
    onOpenHistory: () -> Unit,
    onOpenSensors: () -> Unit,
) {
    val zone = remember { ZoneId.systemDefault() }
    val stats = remember(state.history) { weekStats(state.history, Instant.now(), zone) }
    val last = state.history.maxByOrNull { it.startedAt }
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Spacer(Modifier.height(4.dp))
        Header(user, onOpenProfiles)
        if (state.workout == null) {
            StartHero(onStartWorkout)
        } else {
            val done = state.blocks.sumOf { b -> b.sets.count { it.endedAt != null } }
            ResumeHero(state.workout.startedAt, done, onResumeWorkout)
        }
        SectionTitle(stringResource(R.string.home_this_week))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            StatCard(
                stats.workouts.toString(),
                stringResource(R.string.home_stat_workouts),
                Icons.Filled.FitnessCenter,
                Modifier.weight(1f),
            )
            StatCard(
                stats.sets.toString(),
                stringResource(R.string.home_stat_sets),
                Icons.Filled.Layers,
                Modifier.weight(1f),
            )
            StatCard(
                stats.exercises.toString(),
                stringResource(R.string.home_stat_exercises),
                Icons.Filled.Bolt,
                Modifier.weight(1f),
            )
        }
        if (last != null) {
            LastWorkoutCard(last, state.uploads[last.id] ?: UploadState.NotConfigured, zone, onOpenHistory)
        }
        SensorChip(sensor, onOpenSensors)
        Spacer(Modifier.height(8.dp))
    }
}

@Composable
private fun Header(
    user: User,
    onOpenProfiles: () -> Unit,
) {
    val date = remember { DateFormat.getDateInstance(DateFormat.FULL).format(Date()) }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        Avatar(
            name = user.displayName,
            size = 52.dp,
            modifier =
                Modifier.clickable(
                    onClickLabel = stringResource(R.string.profiles_title),
                    onClick = onOpenProfiles,
                ),
        )
        Column {
            Text(
                stringResource(R.string.home_greeting, user.displayName),
                style = MaterialTheme.typography.headlineSmall,
            )
            Text(date, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun heroBrush(): Brush {
    val scheme = MaterialTheme.colorScheme
    return Brush.linearGradient(listOf(scheme.primary, lerp(scheme.primary, scheme.tertiary, HERO_BLEND)))
}

@Composable
private fun StartHero(onStart: () -> Unit) {
    Card(
        onClick = onStart,
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primary),
    ) {
        Row(
            Modifier.background(heroBrush()).padding(24.dp).fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Icon(
                Icons.Filled.PlayArrow,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onPrimary,
                modifier = Modifier.size(48.dp),
            )
            Column {
                Text(
                    stringResource(R.string.workout_start),
                    style = MaterialTheme.typography.headlineSmall,
                    color = MaterialTheme.colorScheme.onPrimary,
                )
                Text(
                    stringResource(R.string.home_start_hint),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onPrimary,
                )
            }
        }
    }
}

@Composable
private fun ResumeHero(
    startedAt: Long,
    setsDone: Int,
    onResume: () -> Unit,
) {
    val now by rememberTicker()
    Card(
        onClick = onResume,
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primary),
    ) {
        Column(
            Modifier.background(heroBrush()).padding(24.dp).fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                stringResource(R.string.home_resume),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onPrimary,
            )
            Text(
                formatElapsed(elapsedSeconds(startedAt, now)),
                style = MaterialTheme.typography.displayMedium.tabular(),
                color = MaterialTheme.colorScheme.onPrimary,
            )
            Text(
                stringResource(R.string.home_sets_done, setsDone),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onPrimary,
            )
        }
    }
}

@Composable
private fun LastWorkoutCard(
    workout: WorkoutSummary,
    upload: UploadState,
    zone: ZoneId,
    onClick: () -> Unit,
) {
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                stringResource(R.string.home_last_workout),
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.primary,
            )
            Text(workout.name, style = MaterialTheme.typography.titleLarge)
            Text(
                relativeDay(workout.startedAt, zone) + " · " +
                    stringResource(R.string.history_counts, workout.exerciseCount, workout.setCount),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            UploadStatusChip(upload)
        }
    }
}

/** "Today", "Yesterday", "3 days ago" or a date. */
@Composable
fun relativeDay(
    startedAt: Long,
    zone: ZoneId,
): String {
    val days = daysAgo(startedAt, Instant.now(), zone)
    return when {
        days <= 0L -> stringResource(R.string.date_today)
        days == 1L -> stringResource(R.string.date_yesterday)
        days < RELATIVE_DAYS_LIMIT -> stringResource(R.string.date_days_ago, days.toInt())
        else -> DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(startedAt))
    }
}

@Composable
private fun SensorChip(
    sensor: SessionState,
    onOpen: () -> Unit,
) {
    val (text, tone, icon) = sensorChipContent(sensor.phase)
    StatusChip(
        text = stringResource(text),
        tone = tone,
        icon = icon,
        modifier = Modifier.clickable(onClickLabel = stringResource(R.string.workout_sensor_open), onClick = onOpen),
    )
}

private fun sensorChipContent(phase: SessionPhase): Triple<Int, StatusTone, ImageVector> =
    when (phase) {
        SessionPhase.RECORDING ->
            Triple(
                R.string.workout_sensor_recording,
                StatusTone.ERROR,
                Icons.Filled.FiberManualRecord,
            )
        SessionPhase.SAVING -> Triple(R.string.workout_sensor_saving, StatusTone.WARNING, Icons.Filled.Timer)
        SessionPhase.CONNECTED -> Triple(R.string.workout_sensor_connected, StatusTone.SUCCESS, Icons.Filled.Sensors)
        else -> Triple(R.string.workout_sensor_none, StatusTone.NEUTRAL, Icons.Filled.SensorsOff)
    }
