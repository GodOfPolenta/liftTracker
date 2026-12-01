// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.history

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CloudUpload
import androidx.compose.material.icons.filled.FitnessCenter
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.R
import io.github.lifttracker.app.data.WorkoutExport
import io.github.lifttracker.app.db.WorkoutSummary
import io.github.lifttracker.app.ui.components.StatusChip
import io.github.lifttracker.app.ui.components.StatusTone
import io.github.lifttracker.app.ui.components.UploadStatusChip
import io.github.lifttracker.app.ui.workout.WorkoutViewModel
import io.github.lifttracker.core.sync.UploadRules
import io.github.lifttracker.core.sync.UploadState
import io.github.lifttracker.core.workout.WorkoutDocument
import java.io.File
import java.text.DateFormat
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Date
import java.util.Locale

@Composable
fun HistoryScreen(
    vm: WorkoutViewModel,
    onStartWorkout: () -> Unit,
) {
    val state by vm.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val zone = remember { ZoneId.systemDefault() }
    val groups = remember(state.history) { groupByMonth(state.history, zone) }
    val monthFormat = remember { DateTimeFormatter.ofPattern("LLLL yyyy", Locale.getDefault()) }
    val dateFormat = remember { DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT) }
    val anyPending = state.history.any { UploadRules.needsUpload(state.uploads[it.id] ?: UploadState.NotConfigured) }

    LaunchedEffect(vm) { vm.exportReady.collect { shareWorkout(context, it) } }

    if (!state.loading && state.history.isEmpty()) {
        EmptyHistory(onStartWorkout)
        return
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "title") {
            Text(
                stringResource(R.string.workout_history),
                style = MaterialTheme.typography.headlineMedium,
                modifier = Modifier.padding(top = 8.dp),
            )
        }
        if (anyPending) {
            item(key = "send-all") {
                FilledTonalButton(onClick = vm::sendAllPending, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Filled.CloudUpload, contentDescription = null, modifier = Modifier.size(18.dp))
                    Text(stringResource(R.string.upload_send_all), modifier = Modifier.padding(start = 8.dp))
                }
            }
        }
        groups.forEach { group ->
            item(key = "m-${group.month}") {
                Text(
                    group.month
                        .atDay(1)
                        .format(monthFormat)
                        .replaceFirstChar { it.titlecase(Locale.getDefault()) },
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(top = 8.dp),
                )
            }
            items(group.workouts, key = { it.id }) { w ->
                val upload = state.uploads[w.id] ?: UploadState.NotConfigured
                WorkoutCard(
                    workout = w,
                    whenText = dateFormat.format(Date(w.startedAt)),
                    upload = upload,
                    onSend = { vm.send(w.id) },
                    onShare = { vm.export(w.id) },
                )
            }
        }
    }
}

@Composable
private fun WorkoutCard(
    workout: WorkoutSummary,
    whenText: String,
    upload: UploadState,
    onSend: () -> Unit,
    onShare: () -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh),
    ) {
        Column(
            Modifier.padding(start = 16.dp, top = 12.dp, end = 4.dp, bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(workout.name, style = MaterialTheme.typography.titleMedium)
                    Text(
                        whenText,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (UploadRules.needsUpload(upload)) {
                    IconButton(onClick = onSend) {
                        Icon(Icons.Filled.CloudUpload, contentDescription = stringResource(R.string.upload_send))
                    }
                }
                IconButton(onClick = onShare) {
                    Icon(Icons.Filled.Share, contentDescription = stringResource(R.string.workout_share))
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatusChip(
                    stringResource(R.string.history_chip_exercises, workout.exerciseCount),
                    StatusTone.NEUTRAL,
                    icon = Icons.Filled.FitnessCenter,
                )
                StatusChip(
                    stringResource(R.string.history_chip_sets, workout.setCount),
                    StatusTone.NEUTRAL,
                    icon = Icons.Filled.Layers,
                )
                if (workout.recordingCount > 0) {
                    StatusChip(
                        stringResource(R.string.history_chip_recordings, workout.recordingCount),
                        StatusTone.INFO,
                        icon = Icons.Filled.Sensors,
                    )
                }
            }
            UploadStatusChip(upload)
        }
    }
}

@Composable
private fun EmptyHistory(onStart: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
    ) {
        Icon(
            Icons.Filled.History,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(72.dp),
        )
        Text(
            stringResource(R.string.workout_history_empty),
            style = MaterialTheme.typography.titleMedium,
            textAlign = TextAlign.Center,
        )
        Text(
            stringResource(R.string.history_empty_hint),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
        Button(onClick = onStart) { Text(stringResource(R.string.workout_start)) }
    }
}

private fun shareWorkout(
    context: Context,
    export: WorkoutExport,
) {
    val dir = File(context.cacheDir, "exports").apply { mkdirs() }
    val json = File(dir, WorkoutDocument.fileName(export.workoutId))
    json.writeText(export.json)
    val authority = "${context.packageName}.files"
    val uris =
        ArrayList<Uri>(
            (listOf(json) + export.recordingPaths.map(::File).filter { it.exists() })
                .map { FileProvider.getUriForFile(context, authority, it) },
        )
    val intent =
        Intent(Intent.ACTION_SEND_MULTIPLE).apply {
            type = "*/*"
            putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    context.startActivity(Intent.createChooser(intent, null))
}
