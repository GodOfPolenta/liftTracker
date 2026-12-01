// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.workout

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CloudUpload
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.R
import io.github.lifttracker.app.data.WorkoutExport
import io.github.lifttracker.app.db.WorkoutSetEntity
import io.github.lifttracker.app.db.WorkoutSummary
import io.github.lifttracker.app.sensor.SessionPhase
import io.github.lifttracker.app.sensor.SessionState
import io.github.lifttracker.core.sync.UploadError
import io.github.lifttracker.core.sync.UploadRules
import io.github.lifttracker.core.sync.UploadState
import io.github.lifttracker.core.workout.WorkoutDocument
import java.io.File
import java.text.DateFormat
import java.util.Date

private const val BIG_BUTTON_HEIGHT_DP = 72
private const val SECONDS_PER_MINUTE = 60
private const val MS_PER_S = 1000L
private const val SET_NORMAL = "normal"
private const val SET_WARMUP = "warmup"

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WorkoutScreen(
    vm: WorkoutViewModel,
    onBack: () -> Unit,
    onOpenSensors: () -> Unit,
    onOpenServer: () -> Unit,
) {
    val state by vm.state.collectAsStateWithLifecycle()
    val sensor by vm.sensorState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var confirmFinish by rememberSaveable { mutableStateOf(false) }
    var editingSetId by rememberSaveable { mutableStateOf<String?>(null) }
    BackHandler(onBack = onBack)

    LaunchedEffect(vm) { vm.exportReady.collect { shareWorkout(context, it) } }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.workout_title)) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = stringResource(R.string.action_back),
                        )
                    }
                },
                actions = {
                    IconButton(onClick = onOpenServer) {
                        Icon(Icons.Filled.Settings, contentDescription = stringResource(R.string.server_title))
                    }
                },
            )
        },
        bottomBar = {
            if (state.workout != null) {
                SetBar(
                    inSet = state.openSet != null,
                    enabled = state.blocks.isNotEmpty() && !state.finishing,
                    finishing = state.finishing,
                    onToggle = vm::toggleSet,
                    onFinish = { confirmFinish = true },
                )
            }
        },
    ) { padding ->
        if (state.loading) return@Scaffold
        if (state.workout == null) {
            HistoryList(
                modifier = Modifier.padding(padding),
                history = state.history,
                uploads = state.uploads,
                sensor = sensor,
                onStart = vm::startWorkout,
                onShare = vm::export,
                onSend = vm::send,
                onSendAll = vm::sendAllPending,
                onOpenSensors = onOpenSensors,
            )
        } else {
            ActiveWorkout(
                modifier = Modifier.padding(padding),
                vm = vm,
                sensor = sensor,
                onOpenSensors = onOpenSensors,
                onEditSet = { editingSetId = it.id },
            )
        }
    }

    if (confirmFinish) {
        AlertDialog(
            onDismissRequest = { confirmFinish = false },
            title = { Text(stringResource(R.string.workout_finish_title)) },
            text = { Text(stringResource(R.string.workout_finish_text)) },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmFinish = false
                        vm.finish()
                    },
                ) { Text(stringResource(R.string.workout_finish)) }
            },
            dismissButton = {
                TextButton(onClick = { confirmFinish = false }) { Text(stringResource(R.string.action_cancel)) }
            },
        )
    }

    val editing = state.blocks.flatMap { b -> b.sets.map { b to it } }.firstOrNull { it.second.id == editingSetId }
    if (editing != null) {
        val (block, set) = editing
        AlertDialog(
            onDismissRequest = { editingSetId = null },
            title = { Text(stringResource(R.string.workout_set_edit, block.sets.indexOf(set) + 1)) },
            text = {
                SetForm(
                    key = set.id,
                    initialReps = set.reps,
                    initialLoad = set.loadKg,
                    initialType = set.setType,
                    onSave = { r, l, t ->
                        vm.saveSet(set, r, l, t)
                        editingSetId = null
                    },
                    onDelete = {
                        vm.deleteSet(set)
                        editingSetId = null
                    },
                )
            },
            confirmButton = {},
            dismissButton = {
                TextButton(onClick = { editingSetId = null }) { Text(stringResource(R.string.action_cancel)) }
            },
        )
    }
}

@Composable
private fun SetBar(
    inSet: Boolean,
    enabled: Boolean,
    finishing: Boolean,
    onToggle: () -> Unit,
    onFinish: () -> Unit,
) {
    Column(
        Modifier.fillMaxWidth().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Button(
            onClick = onToggle,
            enabled = enabled,
            modifier = Modifier.fillMaxWidth().height(BIG_BUTTON_HEIGHT_DP.dp),
            colors =
                if (inSet) {
                    ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)
                } else {
                    ButtonDefaults.buttonColors()
                },
        ) {
            Text(
                stringResource(if (inSet) R.string.workout_set_end else R.string.workout_set_start),
                style = MaterialTheme.typography.headlineSmall,
            )
        }
        OutlinedButton(onClick = onFinish, enabled = !finishing, modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(if (finishing) R.string.workout_finishing else R.string.workout_finish))
        }
    }
}

@Composable
private fun HistoryList(
    modifier: Modifier,
    history: List<WorkoutSummary>,
    uploads: Map<String, UploadState>,
    sensor: SessionState,
    onStart: () -> Unit,
    onShare: (String) -> Unit,
    onSend: (String) -> Unit,
    onSendAll: () -> Unit,
    onOpenSensors: () -> Unit,
) {
    val dateFormat = remember { DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT) }
    LazyColumn(
        modifier = modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Button(
                    onClick = onStart,
                    modifier = Modifier.fillMaxWidth().height(BIG_BUTTON_HEIGHT_DP.dp),
                ) {
                    Text(stringResource(R.string.workout_start), style = MaterialTheme.typography.titleLarge)
                }
                SensorLine(sensor, onOpenSensors, onStartRecording = null)
                Text(stringResource(R.string.workout_history), style = MaterialTheme.typography.titleMedium)
                if (history.isEmpty()) Text(stringResource(R.string.workout_history_empty))
                if (history.any { UploadRules.needsUpload(uploads[it.id] ?: UploadState.NotConfigured) }) {
                    OutlinedButton(onClick = onSendAll) { Text(stringResource(R.string.upload_send_all)) }
                }
            }
        }
        items(history, key = { it.id }) { w ->
            ListItem(
                headlineContent = { Text(w.name) },
                supportingContent = {
                    Text(
                        dateFormat.format(Date(w.startedAt)) + "\n" +
                            stringResource(
                                R.string.workout_history_summary,
                                w.exerciseCount,
                                w.setCount,
                                w.recordingCount,
                            ) + "\n" + uploadStateText(uploads[w.id] ?: UploadState.NotConfigured),
                    )
                },
                trailingContent = {
                    Row {
                        if (UploadRules.needsUpload(uploads[w.id] ?: UploadState.NotConfigured)) {
                            IconButton(onClick = { onSend(w.id) }) {
                                Icon(
                                    Icons.Filled.CloudUpload,
                                    contentDescription = stringResource(R.string.upload_send),
                                )
                            }
                        }
                        IconButton(onClick = { onShare(w.id) }) {
                            Icon(Icons.Filled.Share, contentDescription = stringResource(R.string.workout_share))
                        }
                    }
                },
            )
        }
    }
}

@Composable
private fun uploadStateText(state: UploadState): String =
    when (state) {
        UploadState.NotConfigured -> stringResource(R.string.upload_state_not_configured)
        UploadState.Pending -> stringResource(R.string.upload_state_pending)
        UploadState.Uploaded -> stringResource(R.string.upload_state_uploaded)
        is UploadState.Failed -> stringResource(R.string.upload_state_error, uploadErrorText(state.error))
    }

@Composable
internal fun uploadErrorText(error: UploadError): String =
    stringResource(
        when (error) {
            UploadError.UNREACHABLE -> R.string.upload_error_unreachable
            UploadError.SERVER -> R.string.upload_error_server
            UploadError.UNAUTHORIZED -> R.string.upload_error_unauthorized
            UploadError.RECORDING_CONFLICT -> R.string.upload_error_recording_conflict
            UploadError.RECORDING_MISSING -> R.string.upload_error_recording_missing
            UploadError.RECORDING_INVALID -> R.string.upload_error_recording_invalid
            UploadError.REJECTED -> R.string.upload_error_rejected
        },
    )

@Composable
private fun SensorLine(
    sensor: SessionState,
    onOpenSensors: () -> Unit,
    onStartRecording: (() -> Unit)?,
) {
    val text =
        when (sensor.phase) {
            SessionPhase.RECORDING -> R.string.workout_sensor_recording
            SessionPhase.SAVING -> R.string.workout_sensor_saving
            SessionPhase.CONNECTED -> R.string.workout_sensor_connected
            else -> R.string.workout_sensor_none
        }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(stringResource(text), modifier = Modifier.weight(1f))
        if (sensor.phase == SessionPhase.CONNECTED && onStartRecording != null) {
            TextButton(onClick = onStartRecording) { Text(stringResource(R.string.workout_sensor_start_recording)) }
        }
        TextButton(onClick = onOpenSensors) { Text(stringResource(R.string.workout_sensor_open)) }
    }
}

@Composable
private fun ActiveWorkout(
    modifier: Modifier,
    vm: WorkoutViewModel,
    sensor: SessionState,
    onOpenSensors: () -> Unit,
    onEditSet: (WorkoutSetEntity) -> Unit,
) {
    val state by vm.state.collectAsStateWithLifecycle()
    val current = state.blocks.lastOrNull()
    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            SensorLine(sensor, onOpenSensors, onStartRecording = vm::startRecording)
        }
        item {
            if (state.picking) {
                ExercisePicker(vm, state, canCancel = current != null)
            } else if (current != null) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        stringResource(R.string.workout_exercise_current, vm.displayName(current.exercise)),
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = vm::changeExercise, enabled = state.openSet == null) {
                        Text(stringResource(R.string.workout_exercise_change))
                    }
                }
            }
        }
        state.openSet?.let { open ->
            item {
                val n = current?.sets?.indexOfFirst { it.id == open.id }?.plus(1) ?: open.position
                Card(Modifier.fillMaxWidth()) {
                    Text(
                        stringResource(R.string.workout_set_in_progress, n),
                        style = MaterialTheme.typography.titleLarge,
                        modifier = Modifier.padding(16.dp),
                    )
                }
            }
        }
        state.editSet?.let { set ->
            item {
                val block = state.blocks.firstOrNull { it.entry.id == set.workoutExerciseId }
                val (reps, load) = prefillFor(set, block?.sets.orEmpty())
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            stringResource(R.string.workout_set_inputs, (block?.sets?.indexOf(set) ?: 0) + 1),
                            style = MaterialTheme.typography.titleMedium,
                        )
                        SetForm(
                            key = set.id,
                            initialReps = reps,
                            initialLoad = load,
                            initialType = set.setType,
                            onSave = { r, l, t -> vm.saveSet(set, r, l, t) },
                            onDelete = null,
                        )
                    }
                }
            }
        }
        state.blocks.reversed().forEach { block ->
            item(key = "h-${block.entry.id}") {
                Text(
                    vm.displayName(block.exercise),
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.padding(top = 8.dp),
                )
                HorizontalDivider()
            }
            items(block.sets, key = { it.id }) { set ->
                SetRow(
                    index = block.sets.indexOf(set) + 1,
                    set = set,
                    onClick = if (set.endedAt != null) ({ onEditSet(set) }) else null,
                )
            }
        }
    }
}

@Composable
private fun ExercisePicker(
    vm: WorkoutViewModel,
    state: WorkoutUiState,
    canCancel: Boolean,
) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(stringResource(R.string.workout_exercise_pick), style = MaterialTheme.typography.titleMedium)
        OutlinedTextField(
            value = state.query,
            onValueChange = vm::onQueryChange,
            label = { Text(stringResource(R.string.workout_exercise_search)) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        state.suggestions.forEach { ex ->
            TextButton(onClick = { vm.select(ex) }, modifier = Modifier.fillMaxWidth()) {
                Text(vm.displayName(ex), modifier = Modifier.fillMaxWidth())
            }
        }
        if (state.canAddQuery) {
            OutlinedButton(onClick = vm::addCustom, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.workout_exercise_add, state.query.trim()))
            }
        }
        if (canCancel) {
            TextButton(onClick = vm::cancelPicking) { Text(stringResource(R.string.action_cancel)) }
        }
    }
}

@Composable
private fun SetRow(
    index: Int,
    set: WorkoutSetEntity,
    onClick: (() -> Unit)?,
) {
    val seconds = ((set.endedAt ?: set.startedAt ?: 0L) - (set.startedAt ?: 0L)) / MS_PER_S
    val duration = "%d:%02d".format(seconds / SECONDS_PER_MINUTE, seconds % SECONDS_PER_MINUTE)
    val reps = set.reps
    val load = set.loadKg
    val values =
        when {
            reps != null && load != null -> stringResource(R.string.workout_reps_load, reps, formatKg(load))
            reps != null -> stringResource(R.string.workout_reps_only, reps)
            load != null -> stringResource(R.string.workout_load_only, formatKg(load))
            else -> ""
        }
    val warmup = if (set.setType == SET_WARMUP) " · " + stringResource(R.string.workout_type_warmup) else ""
    ListItem(
        modifier = if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier,
        headlineContent = { Text(stringResource(R.string.workout_set_label, index) + warmup) },
        supportingContent = { Text(listOf(duration, values).filter { it.isNotEmpty() }.joinToString(" · ")) },
    )
}

/** Optional reps and load inputs of one set, plus the warm-up / normal choice. */
@Composable
private fun SetForm(
    key: String,
    initialReps: Int?,
    initialLoad: Double?,
    initialType: String,
    onSave: (reps: Int?, loadKg: Double?, setType: String) -> Unit,
    onDelete: (() -> Unit)?,
) {
    var reps by remember(key) { mutableStateOf(initialReps?.toString().orEmpty()) }
    var load by remember(key) { mutableStateOf(initialLoad?.let(::formatKg).orEmpty()) }
    var type by remember(key) { mutableStateOf(initialType) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(
            value = reps,
            onValueChange = { reps = it.filter(Char::isDigit) },
            label = { Text(stringResource(R.string.workout_reps)) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth(),
        )
        Row(verticalAlignment = Alignment.CenterVertically) {
            OutlinedButton(onClick = { load = formatKg(((parseKg(load) ?: 0.0) - LOAD_STEP_KG).coerceAtLeast(0.0)) }) {
                Text("−2.5")
            }
            OutlinedTextField(
                value = load,
                onValueChange = { load = it },
                label = { Text(stringResource(R.string.workout_load)) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.weight(1f).padding(horizontal = 8.dp),
            )
            OutlinedButton(onClick = { load = formatKg((parseKg(load) ?: 0.0) + LOAD_STEP_KG) }) { Text("+2.5") }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(
                selected = type == SET_WARMUP,
                onClick = { type = SET_WARMUP },
                label = { Text(stringResource(R.string.workout_type_warmup)) },
            )
            FilterChip(
                selected = type != SET_WARMUP,
                onClick = { type = SET_NORMAL },
                label = { Text(stringResource(R.string.workout_type_normal)) },
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = { onSave(parseReps(reps), parseKg(load), type) }, modifier = Modifier.weight(1f)) {
                Text(stringResource(R.string.action_save))
            }
            if (onDelete != null) {
                OutlinedButton(onClick = onDelete) { Text(stringResource(R.string.action_delete)) }
            }
        }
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
