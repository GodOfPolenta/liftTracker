// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.workout

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.lifttracker.app.R
import io.github.lifttracker.app.db.WorkoutSetEntity
import io.github.lifttracker.app.ui.components.AppTextField
import io.github.lifttracker.app.ui.components.ChoiceButton
import io.github.lifttracker.app.ui.components.PrimaryButton
import io.github.lifttracker.app.ui.components.SecondaryButton
import io.github.lifttracker.app.ui.components.StatusChip
import io.github.lifttracker.app.ui.components.StatusTone
import io.github.lifttracker.app.ui.components.formatElapsed
import io.github.lifttracker.app.ui.theme.extraColors
import io.github.lifttracker.app.ui.theme.tabular

private const val SET_NORMAL = "normal"
private const val SET_WARMUP = "warmup"
private const val MS_PER_S = 1000L
private const val REPS_STEP = 1

/** Rows of ended sets: tick, number, reps × load, duration and a warm-up tag; tapping a row edits the set. */
@Composable
fun SetTable(
    sets: List<WorkoutSetEntity>,
    onEditSet: (WorkoutSetEntity) -> Unit,
) {
    Column {
        sets.forEachIndexed { i, set ->
            if (set.endedAt != null) SetRow(i + 1, set) { onEditSet(set) }
        }
    }
}

@Composable
private fun SetRow(
    index: Int,
    set: WorkoutSetEntity,
    onClick: () -> Unit,
) {
    val seconds = ((set.endedAt ?: set.startedAt ?: 0L) - (set.startedAt ?: 0L)) / MS_PER_S
    val reps = set.reps
    val load = set.loadKg
    val values =
        when {
            reps != null && load != null -> stringResource(R.string.workout_reps_load, reps, formatKg(load))
            reps != null -> stringResource(R.string.workout_reps_only, reps)
            load != null -> stringResource(R.string.workout_load_only, formatKg(load))
            else -> "–"
        }
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            index.toString(),
            style = MaterialTheme.typography.bodyLarge.tabular(),
            color = muted,
            modifier = Modifier.width(24.dp),
        )
        Text(values, style = MaterialTheme.typography.titleSmall.tabular(), modifier = Modifier.weight(1f))
        if (set.setType == SET_WARMUP) StatusChip(stringResource(R.string.workout_type_warmup), StatusTone.WARNING)
        Text(formatElapsed(seconds), style = MaterialTheme.typography.bodyMedium.tabular(), color = muted)
        Icon(
            Icons.Filled.Check,
            contentDescription = stringResource(R.string.workout_set_done),
            tint = MaterialTheme.extraColors.ok,
        )
    }
}

/** Optional reps and load inputs of one set, plus the warm-up / normal choice. */
@Composable
fun SetForm(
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
    val repsMinus = stringResource(R.string.workout_reps_minus)
    val repsPlus = stringResource(R.string.workout_reps_plus)
    val loadMinus = stringResource(R.string.workout_load_minus)
    val loadPlus = stringResource(R.string.workout_load_plus)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Stepper(
            minusText = stringResource(R.string.workout_reps_step_minus),
            plusText = stringResource(R.string.workout_reps_step_plus),
            minusDescription = repsMinus,
            plusDescription = repsPlus,
            onMinus = { reps = ((parseReps(reps) ?: 0) - REPS_STEP).coerceAtLeast(0).toString() },
            onPlus = { reps = ((parseReps(reps) ?: 0) + REPS_STEP).toString() },
        ) {
            AppTextField(
                value = reps,
                onValueChange = { reps = it.filter(Char::isDigit) },
                label = stringResource(R.string.workout_reps),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier.weight(1f).padding(horizontal = 8.dp),
            )
        }
        Stepper(
            minusText = stringResource(R.string.workout_load_step_minus),
            plusText = stringResource(R.string.workout_load_step_plus),
            minusDescription = loadMinus,
            plusDescription = loadPlus,
            onMinus = { load = formatKg(((parseKg(load) ?: 0.0) - LOAD_STEP_KG).coerceAtLeast(0.0)) },
            onPlus = { load = formatKg((parseKg(load) ?: 0.0) + LOAD_STEP_KG) },
        ) {
            AppTextField(
                value = load,
                onValueChange = { load = it },
                label = stringResource(R.string.workout_load),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.weight(1f).padding(horizontal = 8.dp),
            )
        }
        val options = listOf(SET_WARMUP to R.string.workout_type_warmup, SET_NORMAL to R.string.workout_type_normal)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            options.forEach { (value, label) ->
                ChoiceButton(
                    stringResource(label),
                    selected = (type == SET_WARMUP) == (value == SET_WARMUP),
                    onClick = { type = value },
                    modifier = Modifier.weight(1f),
                )
            }
        }
        PrimaryButton(stringResource(R.string.action_save), onClick = { onSave(parseReps(reps), parseKg(load), type) })
        if (onDelete != null) {
            SecondaryButton(
                stringResource(R.string.action_delete),
                onClick = onDelete,
                modifier = Modifier.fillMaxWidth(),
                danger = true,
            )
        }
    }
}

@Composable
private fun Stepper(
    minusText: String,
    plusText: String,
    minusDescription: String,
    plusDescription: String,
    onMinus: () -> Unit,
    onPlus: () -> Unit,
    field: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit,
) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        SecondaryButton(
            contentPadding = PaddingValues(horizontal = 12.dp),
            onClick = onMinus,
            modifier = Modifier.semantics { contentDescription = minusDescription },
        ) {
            Text(minusText)
        }
        field()
        SecondaryButton(
            contentPadding = PaddingValues(horizontal = 12.dp),
            onClick = onPlus,
            modifier = Modifier.semantics { contentDescription = plusDescription },
        ) {
            Text(plusText)
        }
    }
}
