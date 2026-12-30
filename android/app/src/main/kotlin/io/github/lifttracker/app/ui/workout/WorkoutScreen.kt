// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.workout

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.FiberManualRecord
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Sensors
import androidx.compose.material.icons.filled.SensorsOff
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Timer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.R
import io.github.lifttracker.app.db.WorkoutEntity
import io.github.lifttracker.app.db.WorkoutSetEntity
import io.github.lifttracker.app.sensor.SessionPhase
import io.github.lifttracker.app.sensor.SessionState
import io.github.lifttracker.app.ui.components.AppTextField
import io.github.lifttracker.app.ui.components.BottomBar
import io.github.lifttracker.app.ui.components.LocalOnPanel
import io.github.lifttracker.app.ui.components.PageMargin
import io.github.lifttracker.app.ui.components.PageScaffold
import io.github.lifttracker.app.ui.components.Panel
import io.github.lifttracker.app.ui.components.PrimaryButton
import io.github.lifttracker.app.ui.components.StatusChipButton
import io.github.lifttracker.app.ui.components.StatusTone
import io.github.lifttracker.app.ui.components.TextAction
import io.github.lifttracker.app.ui.components.elapsedSeconds
import io.github.lifttracker.app.ui.components.formatElapsed
import io.github.lifttracker.app.ui.components.rememberTicker
import io.github.lifttracker.app.ui.more.testModeEnabled
import io.github.lifttracker.app.ui.theme.tabular

private const val BIG_BUTTON_HEIGHT_DP = 60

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

    PageScaffold(
        title = { WorkoutTitle(state.workout) },
        onBack = onBack,
        actions = {
            IconButton(onClick = onOpenServer) {
                Icon(Icons.Filled.Settings, contentDescription = stringResource(R.string.server_title))
            }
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
        if (state.loading) return@PageScaffold
        if (state.workout == null) {
            Column(Modifier.padding(padding).padding(horizontal = PageMargin, vertical = 12.dp)) {
                PrimaryButton(stringResource(R.string.workout_start), vm::startWorkout)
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
                TextAction(
                    stringResource(R.string.workout_finish),
                    onClick = {
                        confirmFinish = false
                        vm.finish()
                    },
                )
            },
            dismissButton = {
                TextAction(stringResource(R.string.action_back), onClick = { confirmFinish = false })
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
                CompositionLocalProvider(LocalOnPanel provides true) {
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
                }
            },
            confirmButton = {},
            dismissButton = {
                TextAction(stringResource(R.string.action_cancel), onClick = { editingSetId = null })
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
            style = MaterialTheme.typography.headlineSmall.tabular(),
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
    BottomBar {
        PrimaryButton(
            stringResource(if (inSet) R.string.workout_set_end else R.string.workout_set_start),
            onClick = onToggle,
            enabled = enabled,
            modifier = Modifier.height(BIG_BUTTON_HEIGHT_DP.dp),
        )
        TextAction(
            stringResource(if (finishing) R.string.workout_finishing else R.string.workout_finish),
            onClick = onFinish,
            enabled = !finishing,
        )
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
        StatusChipButton(
            stringResource(text),
            tone,
            icon,
            stringResource(R.string.workout_sensor_open),
            onOpenSensors,
        )
        if (sensor.phase == SessionPhase.CONNECTED) {
            TextAction(stringResource(R.string.workout_sensor_start_recording), onClick = onStartRecording)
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
    val testMode = testModeEnabled()
    val current = state.blocks.lastOrNull()
    val lastEnded =
        state.blocks
            .flatMap { it.sets }
            .mapNotNull { it.endedAt }
            .maxOrNull()
    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = PageMargin, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // A recording in progress must stay within reach to be stopped.
        if (testMode || sensor.phase == SessionPhase.RECORDING) {
            item { SensorLine(sensor, onOpenSensors, onStartRecording = vm::startRecording) }
        }
        state.openSet?.let { open ->
            item {
                val n = current?.sets?.indexOfFirst { it.id == open.id }?.plus(1) ?: open.position
                SetTimerCard(
                    title = stringResource(R.string.workout_set_in_progress, n),
                    sinceMs = open.startedAt,
                    current = true,
                )
            }
        }
        if (state.openSet == null && lastEnded != null) {
            item { SetTimerCard(title = stringResource(R.string.workout_rest), sinceMs = lastEnded, current = false) }
        }
        state.editSet?.let { set ->
            item {
                val block = state.blocks.firstOrNull { it.entry.id == set.workoutExerciseId }
                val (reps, load) = prefillFor(set, block?.sets.orEmpty())
                Panel(Modifier.fillMaxWidth()) {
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

/** Ticking timer since [sinceMs]: the set in progress ([current], framed), or the rest after the last set. */
@Composable
private fun SetTimerCard(
    title: String,
    sinceMs: Long?,
    current: Boolean,
) {
    val now by rememberTicker()
    val frame =
        if (current) {
            Modifier.border(2.dp, MaterialTheme.colorScheme.onSurface, MaterialTheme.shapes.large)
        } else {
            Modifier
        }
    Panel(Modifier.fillMaxWidth().then(frame)) {
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(
                formatElapsed(if (sinceMs == null) 0L else elapsedSeconds(sinceMs, now)),
                style = MaterialTheme.typography.displayMedium.tabular(),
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
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(name, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
            TextAction(stringResource(R.string.workout_exercise_change), onClick = onChange, enabled = canChange)
        }
        SetTable(sets, onEditSet)
        HorizontalDivider()
    }
}

@Composable
private fun CompactExerciseCard(
    name: String,
    sets: List<WorkoutSetEntity>,
    onEditSet: (WorkoutSetEntity) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(name, style = MaterialTheme.typography.titleLarge)
        SetTable(sets, onEditSet)
        HorizontalDivider()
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
        AppTextField(
            value = state.query,
            onValueChange = vm::onQueryChange,
            label = stringResource(R.string.workout_exercise_search),
            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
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
            TextAction(stringResource(R.string.action_cancel), onClick = vm::cancelPicking)
        }
    }
}

@Composable
private fun SuggestionRow(
    text: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    onClick: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, contentDescription = null, modifier = Modifier.size(20.dp))
        Text(text)
    }
}
