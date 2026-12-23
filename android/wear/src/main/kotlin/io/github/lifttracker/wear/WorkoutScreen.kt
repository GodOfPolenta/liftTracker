// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.CircularProgressIndicator
import androidx.wear.compose.material3.CompactButton
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.EdgeButtonSize
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.PickerGroup
import androidx.wear.compose.material3.PickerState
import androidx.wear.compose.material3.ProgressIndicatorDefaults
import androidx.wear.compose.material3.Text
import kotlinx.coroutines.flow.drop
import java.text.NumberFormat

private const val TEXT_WIDTH = 0.66f
private const val MESSAGE_WIDTH = 0.76f
private const val PICKER_WIDTH = 0.42f
private const val PICKER_HEIGHT = 0.33f
private const val LONG_VALUE = 4
private const val SECONDS_PER_MINUTE = 60
private const val BPM_TOP = 0.035f
private val DOT = 6.dp

/** Everything is centred and symmetrical, for either hand and either wrist. */
@Composable
fun WorkoutScreen(
    state: WorkoutScreenState,
    onConfirm: (load: Double?, reps: Int?) -> Unit,
    onUndo: () -> Unit,
    onRepsTurned: (TurnedReps) -> Unit,
    onLoadTurned: (TurnedLoad) -> Unit,
    onMore: () -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black)) {
        val side = maxWidth
        val set = state.set
        when {
            set != null -> SetContent(state, set, side, onConfirm, onUndo, onRepsTurned, onLoadTurned)
            else -> MessageContent(state, side, onUndo, onMore)
        }
        TopLine(state, side)
    }
}

@Composable
private fun BoxScope.SetContent(
    state: WorkoutScreenState,
    set: SetToDo,
    side: Dp,
    onConfirm: (load: Double?, reps: Int?) -> Unit,
    onUndo: () -> Unit,
    onRepsTurned: (TurnedReps) -> Unit,
    onLoadTurned: (TurnedLoad) -> Unit,
) {
    set.rest?.let { rest ->
        CircularProgressIndicator(
            progress = { rest.fraction },
            modifier = Modifier.fillMaxSize().padding(2.dp),
            startAngle = 130f,
            endAngle = 50f,
            strokeWidth = 4.dp,
            colors =
                ProgressIndicatorDefaults.colors(
                    indicatorColor = MaterialTheme.colorScheme.primary,
                    trackColor = MaterialTheme.colorScheme.outline,
                ),
        )
    }
    Column(
        modifier = Modifier.align(Alignment.TopCenter).padding(top = side * 0.08f).width(side * TEXT_WIDTH),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(statusLine(set), style = MaterialTheme.typography.labelMedium, maxLines = 1)
        Text(
            set.exercise,
            style = MaterialTheme.typography.titleSmall,
            fontFamily = BarlowSemiCondensed,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.basicMarquee(),
        )
    }

    // A new state only when this set or its values change, so turning is not undone by other snapshots.
    val loadState =
        remember(set.setId, set.load, set.loadOptions) {
            PickerState(set.loadOptions.size, set.loadOptions.indexOf(set.shownLoad), false)
        }
    val repsState =
        remember(set.setId, set.reps, set.repsOptions) {
            PickerState(set.repsOptions.size, set.repsOptions.indexOf(set.shownReps), false)
        }
    var repsSelected by remember { mutableStateOf(false) }
    if (!set.noReps) FollowCount(set, repsState, onRepsTurned)
    if (set.weighted) FollowLoad(set, loadState, onLoadTurned)
    if (set.weighted || !set.noReps) {
        ValuePickers(set, loadState, repsState, side, repsSelected) { repsSelected = it }
    }

    ConfirmButton(
        undo = state.undo,
        onConfirm = {
            val load = if (set.weighted) set.loadOptions.getOrNull(loadState.selectedOptionIndex) else set.load
            val reps = if (set.noReps) set.reps else set.repsOptions.getOrNull(repsState.selectedOptionIndex)
            // Without reps the set would be empty: the reps column is selected instead.
            if (set.missingReps(reps)) repsSelected = true else onConfirm(load, reps)
        },
        onUndo = onUndo,
    )
}

/**
 * Moves the reps wheel to a new count without rebuilding it, until the person turns it. Every move of the wheel
 * that was not asked for here is the person's.
 */
@Composable
private fun FollowCount(
    set: SetToDo,
    repsState: PickerState,
    onRepsTurned: (TurnedReps) -> Unit,
) {
    val asked = remember(repsState) { mutableIntStateOf(repsState.selectedOptionIndex) }
    val turned by rememberUpdatedState(onRepsTurned)
    LaunchedEffect(repsState) {
        snapshotFlow { repsState.selectedOptionIndex }.collect { index ->
            if (index != asked.intValue) {
                asked.intValue = index
                turned(TurnedReps(set.setId, set.reps, set.repsOptions.getOrNull(index)))
            }
        }
    }
    LaunchedEffect(repsState, set.shownReps) {
        val index = set.repsOptions.indexOf(set.shownReps)
        if (!set.turned && index >= 0 && index != repsState.selectedOptionIndex) {
            asked.intValue = index
            repsState.scrollToOption(index)
        }
    }
}

/** Reports the load turned by hand, so that it outlives this screen (ambient mode). */
@Composable
private fun FollowLoad(
    set: SetToDo,
    loadState: PickerState,
    onLoadTurned: (TurnedLoad) -> Unit,
) {
    val turned by rememberUpdatedState(onLoadTurned)
    LaunchedEffect(loadState) {
        // The first value is the one the wheel was built with.
        snapshotFlow { loadState.selectedOptionIndex }.drop(1).collect { index ->
            turned(TurnedLoad(set.setId, set.load, set.loadOptions.getOrNull(index)))
        }
    }
}

@Composable
private fun BoxScope.ValuePickers(
    set: SetToDo,
    loadState: PickerState,
    repsState: PickerState,
    side: Dp,
    repsSelected: Boolean,
    onRepsSelected: (Boolean) -> Unit,
) {
    val loadActive = set.weighted && (set.noReps || !repsSelected)
    val locale = LocalConfiguration.current.locales[0]
    val format = remember(locale) { NumberFormat.getNumberInstance(locale).apply { isGroupingUsed = false } }
    val none = stringResource(R.string.workout_no_value)
    val loadText = { index: Int -> set.loadOptions.getOrNull(index)?.let(format::format) ?: none }
    val repsText = { index: Int -> set.repsOptions.getOrNull(index)?.toString() ?: none }
    val width = side * PICKER_WIDTH
    Column(
        modifier = Modifier.align(Alignment.Center),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            if (set.weighted) PickerLabel(set.loadLabel, width)
            // Only the label changes with a count, so that nothing else moves.
            if (set.noReps) {
                Unit
            } else if (set.counted != null && set.repsOptions.getOrNull(repsState.selectedOptionIndex) == set.counted) {
                PickerLabel(stringResource(R.string.workout_counted), width, MaterialTheme.colorScheme.primary)
            } else {
                PickerLabel(set.repsLabel, width)
            }
        }
        PickerGroup(
            selectedPickerState = if (loadActive) loadState else repsState,
            modifier = Modifier.height(side * PICKER_HEIGHT),
            autoCenter = false,
        ) {
            if (set.weighted) {
                PickerGroupItem(
                    pickerState = loadState,
                    selected = loadActive,
                    onSelected = { onRepsSelected(false) },
                    modifier = Modifier.width(width),
                    contentDescription = { "${set.loadLabel}: ${loadText(loadState.selectedOptionIndex)}" },
                ) { index, selected -> PickerValue(loadText(index), selected) }
            }
            if (!set.noReps) {
                PickerGroupItem(
                    pickerState = repsState,
                    selected = !loadActive,
                    onSelected = { onRepsSelected(true) },
                    modifier = Modifier.width(width),
                    contentDescription = { "${set.repsLabel}: ${repsText(repsState.selectedOptionIndex)}" },
                ) { index, selected -> PickerValue(repsText(index), selected) }
            }
        }
    }
}

@Composable
private fun PickerLabel(
    text: String,
    width: Dp,
    color: Color = MaterialTheme.colorScheme.onSurfaceVariant,
) {
    Text(
        text,
        modifier = Modifier.width(width),
        style = MaterialTheme.typography.labelSmall,
        color = color,
        textAlign = TextAlign.Center,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
}

@Composable
private fun PickerValue(
    text: String,
    selected: Boolean,
) {
    Text(
        text,
        style =
            if (text.length > LONG_VALUE) {
                MaterialTheme.typography.numeralExtraSmall
            } else {
                MaterialTheme.typography.numeralSmall
            },
        color = if (selected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
        maxLines = 1,
    )
}

@Composable
private fun BoxScope.ConfirmButton(
    undo: UndoButton,
    onConfirm: () -> Unit,
    onUndo: () -> Unit,
) {
    val confirm = stringResource(R.string.workout_confirm)
    EdgeButton(
        onClick = {
            when (undo) {
                UndoButton.NONE -> onConfirm()
                UndoButton.READY -> onUndo()
                UndoButton.LOCKED -> Unit
            }
        },
        buttonSize = EdgeButtonSize.Small,
        colors =
            if (undo == UndoButton.NONE) {
                ButtonDefaults.buttonColors()
            } else {
                ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.surfaceContainer,
                    contentColor = MaterialTheme.colorScheme.error,
                )
            },
        modifier = Modifier.align(Alignment.BottomCenter),
    ) {
        if (undo == UndoButton.NONE) {
            Icon(painterResource(R.drawable.ic_check), contentDescription = confirm)
        } else {
            Text(stringResource(R.string.workout_undo), maxLines = 1)
        }
    }
}

@Composable
private fun BoxScope.MessageContent(
    state: WorkoutScreenState,
    side: Dp,
    onUndo: () -> Unit,
    onMore: () -> Unit,
) {
    val message =
        when {
            state.hasWorkout -> stringResource(R.string.workout_complete)
            state.permissionMissing -> stringResource(R.string.workout_permission)
            else -> stringResource(R.string.workout_none)
        }
    Column(
        modifier = Modifier.align(Alignment.Center).width(side * MESSAGE_WIDTH),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(message, style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center)
        if (!state.hasWorkout && !state.permissionMissing) {
            Text(
                state.error
                    ?: stringResource(
                        if (state.connected) R.string.workout_connected else R.string.workout_waiting,
                    ),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
        }
        // The undo button takes the bottom of the screen: no room for both.
        if (!state.hasWorkout && state.undo == UndoButton.NONE) {
            // Drawn small; the component keeps a touch target of 48dp.
            CompactButton(onClick = onMore, colors = ButtonDefaults.filledTonalButtonColors()) {
                Text(stringResource(R.string.workout_more), maxLines = 1)
            }
        }
    }
    if (state.undo != UndoButton.NONE) ConfirmButton(state.undo, onConfirm = {}, onUndo = onUndo)
}

/**
 * At the very top, above the set: the heart rate and, when the phone is gone, a dot. Both stay centred, and
 * nothing below moves.
 */
@Composable
private fun BoxScope.TopLine(
    state: WorkoutScreenState,
    side: Dp,
) {
    val dot = state.hasWorkout && !state.connected
    val bpm = state.bpm
    if (bpm == null && !state.heartMissing) {
        if (dot) NotConnectedDot(Modifier.align(Alignment.TopCenter).padding(top = 8.dp))
        return
    }
    val text =
        if (bpm != null) stringResource(R.string.workout_bpm, bpm) else stringResource(R.string.workout_bpm_missing)
    val description =
        if (bpm != null) {
            stringResource(R.string.workout_bpm_description, bpm)
        } else {
            stringResource(R.string.workout_bpm_missing_description)
        }
    Row(
        modifier = Modifier.align(Alignment.TopCenter).padding(top = side * BPM_TOP),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (dot) NotConnectedDot()
        Text(
            text,
            modifier = Modifier.semantics { contentDescription = description },
            fontSize = 11.sp,
            lineHeight = 12.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
        )
        // As wide as the dot, so that the number stays in the middle.
        if (dot) Spacer(Modifier.size(DOT))
    }
}

@Composable
private fun NotConnectedDot(modifier: Modifier = Modifier) {
    val description = stringResource(R.string.workout_not_connected)
    Box(
        modifier
            .size(DOT)
            .background(MaterialTheme.colorScheme.error, CircleShape)
            .semantics { contentDescription = description },
    )
}

/** Set, target and the countdown, on one line. */
@Composable
private fun statusLine(set: SetToDo): AnnotatedString {
    val rest =
        set.rest?.let {
            if (it.leftS == 0L) {
                stringResource(R.string.workout_rest_over)
            } else {
                "%d:%02d".format(it.leftS / SECONDS_PER_MINUTE, it.leftS % SECONDS_PER_MINUTE)
            }
        }
    val restStyle =
        SpanStyle(
            fontFamily = BarlowSemiCondensed,
            fontWeight = FontWeight.Bold,
            color = if (set.rest?.leftS == 0L) WearColors.accentText else Color.Unspecified,
        )
    val labelStyle = SpanStyle(color = if (set.warmup) WearColors.warm else Color.Unspecified)
    val parts =
        listOf(set.label to labelStyle, set.target to SpanStyle(), rest to restStyle)
            .filter { !it.first.isNullOrEmpty() }
    return buildAnnotatedString {
        parts.forEachIndexed { index, (text, style) ->
            if (index > 0) append(" · ")
            withStyle(style) { append(text.orEmpty()) }
        }
    }
}

@Composable
private fun duration(seconds: Long): String {
    val minutes = seconds / SECONDS_PER_MINUTE
    val rest = seconds % SECONDS_PER_MINUTE
    return when {
        minutes == 0L -> stringResource(R.string.workout_seconds, rest)
        rest == 0L -> stringResource(R.string.workout_minutes, minutes)
        else -> stringResource(R.string.workout_minutes_seconds, minutes, rest)
    }
}

/** Wrist down: black, little light, nothing that needs seconds. */
@Composable
fun AmbientWorkoutScreen(state: WorkoutScreenState) {
    val locale = LocalConfiguration.current.locales[0]
    Box(Modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(24.dp)) {
            val set = state.set
            if (set == null) {
                Text(
                    stringResource(if (state.hasWorkout) R.string.workout_complete else R.string.workout_none),
                    color = Color.White,
                    textAlign = TextAlign.Center,
                )
                return@Column
            }
            Text(
                set.exercise,
                color = Color.White,
                fontFamily = BarlowSemiCondensed,
                fontWeight = FontWeight.Bold,
                maxLines = 2,
                textAlign = TextAlign.Center,
            )
            val format = NumberFormat.getNumberInstance(locale).apply { isGroupingUsed = false }
            val none = stringResource(R.string.workout_no_value)
            val reps = set.shownReps?.toString() ?: none
            val load = set.shownLoad?.let(format::format) ?: none
            val values =
                when {
                    set.noReps -> load.takeIf { set.weighted }
                    set.weighted -> "$load × $reps"
                    else -> reps
                }
            values?.let { Text(it, color = Color.White, style = MaterialTheme.typography.numeralSmall) }
            // Its whole length: what is left would be old within seconds. The watch vibrates at the end.
            set.rest?.takeIf { it.leftS > 0 }?.let {
                Text(stringResource(R.string.workout_rest_length, duration(it.totalS)), color = Color.White)
            }
            state.bpm?.let {
                Text(
                    stringResource(R.string.workout_bpm, it),
                    color = Color.White,
                    style = MaterialTheme.typography.labelSmall,
                )
            }
        }
    }
}
