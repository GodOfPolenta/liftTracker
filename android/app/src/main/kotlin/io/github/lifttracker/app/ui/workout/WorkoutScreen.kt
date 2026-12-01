// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.workout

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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.FiberManualRecord
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.SensorsOff
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Timer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.R
import io.github.lifttracker.app.db.WorkoutEntity
import io.github.lifttracker.app.db.WorkoutSetEntity
import io.github.lifttracker.app.sensor.SessionPhase
import io.github.lifttracker.app.sensor.SessionState
import io.github.lifttracker.app.ui.components.StatusChip
import io.github.lifttracker.app.ui.components.StatusTone
import io.github.lifttracker.app.ui.components.elapsedSeconds
import io.github.lifttracker.app.ui.components.formatElapsed
import io.github.lifttracker.app.ui.components.rememberTicker
import io.github.lifttracker.app.ui.theme.tabular

private const val BIG_BUTTON_HEIGHT_DP = 72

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
    var confirmFinish by rememberSaveable { mutableStateOf(false) }
    var editingSetId by rememberSaveable { mutableStateOf<String?>(null) }
    var seenActive by remember { mutableStateOf(false) }
    BackHandler(onBack = onBack)

    // The workout has just been finished (or deleted): leave the screen.
    LaunchedEffect(state.workout, state.loading) {
        if (state.workout != null) {
            seenActive = true
        } else if (seenActive && !state.loading) {
            onBack()
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { WorkoutTitle(state.workout) },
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
            Column(Modifier.padding(padding).padding(24.dp)) {
                Button(onClick = vm::startWorkout, modifier = Modifier.fillMaxWidth().height(BIG_BUTTON_HEIGHT_DP.dp)) {
                    Text(stringResource(R.string.workout_start), style = MaterialTheme.typography.titleLarge)
                }
            }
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

/** Elapsed time of the workout, ticking every second. */
@Composable
private fun WorkoutTitle(workout: WorkoutEntity?) {
    if (workout == null) {
        Text(stringResource(R.string.workout_title))
        return
    }
    val now by rememberTicker()
    Column {
        Text(
            formatElapsed(elapsedSeconds(workout.startedAt, now)),
            style = MaterialTheme.typography.titleLarge.tabular(),
        )
        Text(
            workout.name,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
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
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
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
        TextButton(onClick = onFinish, enabled = !finishing) {
            Text(stringResource(if (finishing) R.string.workout_finishing else R.string.workout_finish))
        }
    }
}

@Composable
private fun SensorLine(
    sensor: SessionState,
    onOpenSensors: () -> Unit,
    onStartRecording: () -> Unit,
) {
    val (text, tone, icon) =
        when (sensor.phase) {
            SessionPhase.RECORDING ->
                Triple(R.string.workout_sensor_recording, StatusTone.ERROR, Icons.Filled.FiberManualRecord)
            SessionPhase.SAVING -> Triple(R.string.workout_sensor_saving, StatusTone.WARNING, Icons.Filled.Timer)
            SessionPhase.CONNECTED ->
                Triple(
                    R.string.workout_sensor_connected,
                    StatusTone.SUCCESS,
                    Icons.Filled.Sensors,
                )
            else -> Triple(R.string.workout_sensor_none, StatusTone.NEUTRAL, Icons.Filled.SensorsOff)
        }
    Row(verticalAlignment = Alignment.CenterVertically) {
        StatusChip(
            stringResource(text),
            tone,
            modifier =
                Modifier.clickable(
                    onClickLabel = stringResource(R.string.workout_sensor_open),
                    onClick = onOpenSensors,
                ),
            icon = icon,
        )
        if (sensor.phase == SessionPhase.CONNECTED) {
            TextButton(onClick = onStartRecording) { Text(stringResource(R.string.workout_sensor_start_recording)) }
        }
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
    val lastEnded =
        state.blocks
            .flatMap { it.sets }
            .mapNotNull { it.endedAt }
            .maxOrNull()
    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { SensorLine(sensor, onOpenSensors, onStartRecording = vm::startRecording) }
        state.openSet?.let { open ->
            item {
                val n = current?.sets?.indexOfFirst { it.id == open.id }?.plus(1) ?: open.position
                SetTimerCard(
                    title = stringResource(R.string.workout_set_in_progress, n),
                    sinceMs = open.startedAt,
                    container = MaterialTheme.colorScheme.primaryContainer,
                    content = MaterialTheme.colorScheme.onPrimaryContainer,
                )
            }
        }
        if (state.openSet == null && lastEnded != null) {
            item {
                SetTimerCard(
                    title = stringResource(R.string.workout_rest),
                    sinceMs = lastEnded,
                    container = MaterialTheme.colorScheme.secondaryContainer,
                    content = MaterialTheme.colorScheme.onSecondaryContainer,
                )
            }
        }
        state.editSet?.let { set ->
            item {
                val block = state.blocks.firstOrNull { it.entry.id == set.workoutExerciseId }
                val (reps, load) = prefillFor(set, block?.sets.orEmpty())
                Card(
                    Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh),
                ) {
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
        item {
            if (state.picking) {
                ExercisePicker(vm, state, canCancel = current != null)
            } else if (current != null) {
                ExerciseCard(
                    name = vm.displayName(current.exercise),
                    sets = current.sets,
                    canChange = state.openSet == null,
                    onChange = vm::changeExercise,
                    onEditSet = onEditSet,
                )
            }
        }
        state.blocks.dropLast(1).reversed().forEach { block ->
            item(key = "h-${block.entry.id}") {
                CompactExerciseCard(vm.displayName(block.exercise), block.sets, onEditSet)
            }
        }
    }
}

/** Ticking timer since [sinceMs]: the set in progress, or the rest after the last set. */
@Composable
private fun SetTimerCard(
    title: String,
    sinceMs: Long?,
    container: Color,
    content: Color,
) {
    val now by rememberTicker()
    Card(
        Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = container, contentColor = content),
    ) {
        Row(
            Modifier.padding(16.dp).fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(
                formatElapsed(if (sinceMs == null) 0L else elapsedSeconds(sinceMs, now)),
                style = MaterialTheme.typography.headlineMedium.tabular(),
            )
        }
    }
}

@Composable
private fun ExerciseCard(
    name: String,
    sets: List<WorkoutSetEntity>,
    canChange: Boolean,
    onChange: () -> Unit,
    onEditSet: (WorkoutSetEntity) -> Unit,
) {
    Card(
        Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(name, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                TextButton(onClick = onChange, enabled = canChange) {
                    Text(stringResource(R.string.workout_exercise_change))
                }
            }
            SetTable(sets, onEditSet, compact = false)
        }
    }
}

@Composable
private fun CompactExerciseCard(
    name: String,
    sets: List<WorkoutSetEntity>,
    onEditSet: (WorkoutSetEntity) -> Unit,
) {
    Card(
        Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow),
    ) {
        Column(
            Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(name, style = MaterialTheme.typography.titleSmall)
            SetTable(sets, onEditSet, compact = true)
        }
    }
}

@Composable
private fun ExercisePicker(
    vm: WorkoutViewModel,
    state: WorkoutUiState,
    canCancel: Boolean,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.workout_exercise_pick), style = MaterialTheme.typography.titleLarge)
        OutlinedTextField(
            value = state.query,
            onValueChange = vm::onQueryChange,
            label = { Text(stringResource(R.string.workout_exercise_search)) },
            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
            singleLine = true,
            keyboardOptions =
                KeyboardOptions(
                    capitalization = androidx.compose.ui.text.input.KeyboardCapitalization.Sentences,
                ),
            modifier = Modifier.fillMaxWidth(),
        )
        state.suggestions.forEach { ex ->
            SuggestionRow(text = vm.displayName(ex), icon = Icons.Filled.Search, onClick = { vm.select(ex) })
        }
        if (state.canAddQuery) {
            SuggestionRow(
                text = stringResource(R.string.workout_exercise_add, state.query.trim()),
                icon = Icons.Filled.Add,
                onClick = vm::addCustom,
            )
        }
        if (canCancel) {
            TextButton(onClick = vm::cancelPicking) { Text(stringResource(R.string.action_cancel)) }
        }
    }
}

@Composable
private fun SuggestionRow(
    text: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    onClick: () -> Unit,
) {
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh),
    ) {
        ListItem(
            colors = ListItemDefaults.colors(containerColor = Color.Transparent),
            leadingContent = {
                Icon(
                    icon,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(20.dp),
                )
            },
            headlineContent = { Text(text) },
        )
    }
}
