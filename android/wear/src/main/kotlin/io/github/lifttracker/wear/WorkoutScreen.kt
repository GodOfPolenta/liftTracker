// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.os.SystemClock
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
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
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
import androidx.compose.ui.unit.Density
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

internal const val TEXT_WIDTH = 0.66f
private const val MESSAGE_WIDTH = 0.76f
private const val PICKER_WIDTH = 0.42f
private const val PICKER_HEIGHT = 0.33f
private const val LONG_VALUE = 4
private const val SECONDS_PER_MINUTE = 60
private const val TOP_LINE = 0.035f
private const val HEADER_TOP = 0.095f
private const val HINT_WIDTH = 0.6f
private const val MAX_FONT_SCALE = 1f
private val DOT = 6.dp
private val TOP_GAP = 6.dp

/** Everything is centred and symmetrical, for either hand and either wrist. */
@Composable
fun WorkoutScreen(
    state: WorkoutScreenState,
    onConfirm: (load: Double?, reps: Int?) -> Unit,
    onUndo: () -> Unit,
    onStart: () -> Unit,
    onCancel: () -> Unit,
    onRepsTurned: (TurnedReps) -> Unit,
    onLoadTurned: (TurnedLoad) -> Unit,
    onMore: () -> Unit,
    onFinish: () -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black)) {
        val side = maxWidth
        val set = state.set
        when {
            set?.cardio != null ->
                CardioContent(state, set, set.cardio, side, onConfirm, onUndo, onStart)
            set?.timed == true -> TimedContent(state, set, side, onConfirm, onUndo, onStart, onCancel, onLoadTurned)
            set != null -> SetContent(state, set, side, onConfirm, onUndo, onRepsTurned, onLoadTurned)
            state.hasWorkout && state.canFinish -> CompleteContent(state, side, onUndo, onFinish)
            else -> MessageContent(state, side, onUndo, onMore)
        }
        // A cardio set draws its own: what it says depends on what is large below it.
        if (set?.cardio == null) TopLine(state, side)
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
    val loadState = rememberLoadState(set)
    val repsState =
        remember(set.setId, set.reps, set.repsOptions) {
            PickerState(set.repsOptions.size, set.repsOptions.indexOf(set.shownReps), false)
        }
    var repsSelected by remember { mutableStateOf(false) }
    // Gone with another set, or when the recording ends.
    var question by remember(set.setId, set.recording) { mutableStateOf<StopQuestion?>(null) }
    val pickedLoad = { if (set.weighted) set.loadOptions.getOrNull(loadState.selectedOptionIndex) else set.load }
    val pickedReps = { if (set.noReps) set.reps else set.repsOptions.getOrNull(repsState.selectedOptionIndex) }
    if (!set.noReps) FollowReps(set, repsState, onRepsTurned)
    if (set.weighted) FollowLoad(set, loadState, onLoadTurned)

    question?.let {
        StopQuestionContent(
            question = it,
            side = side,
            onStop = {
                question = null
                onConfirm(pickedLoad(), pickedReps())
            },
            onGoOn = { question = null },
        )
        return
    }

    SetHeader(set, side, state.hint)
    if (set.weighted || !set.noReps) {
        ValuePickers(set, loadState, repsState, side, repsSelected) { repsSelected = it }
    }

    ConfirmButton(
        undo = state.undo,
        onConfirm = {
            if (state.justBegun) return@ConfirmButton
            val reps = pickedReps()
            when (set.checkTap(reps)) {
                // The reps column is selected instead.
                CheckTap.PICK_REPS -> repsSelected = true
                CheckTap.ASK_STOP -> question = StopQuestion(SystemClock.elapsedRealtime())
                CheckTap.CONFIRM -> onConfirm(pickedLoad(), reps)
            }
        },
        onUndo = onUndo,
    )
}

/** The rest along the edge, and on top the set and the exercise. */
@Composable
private fun BoxScope.SetHeader(
    set: SetToDo,
    side: Dp,
    hint: Boolean,
) {
    // Open at the bottom, where the button is.
    set.rest?.let { RestRing(it, startAngle = 130f, endAngle = 50f, color = MaterialTheme.colorScheme.primary) }
    LimitedTextSize {
        Column(
            modifier = Modifier.align(Alignment.TopCenter).padding(top = side * HEADER_TOP).width(side * TEXT_WIDTH),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // The hint takes the place of all the lines above the wheels: neither numbers nor button move.
            if (hint) {
                Text(
                    stringResource(R.string.finish_hint),
                    // Clear of the rest along the edge.
                    modifier = Modifier.width(side * HINT_WIDTH),
                    style = MaterialTheme.typography.labelMedium,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                )
                return@Column
            }
            Text(statusLine(set), style = MaterialTheme.typography.labelMedium, maxLines = 1)
            GroupLine(set)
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
    }
}

/** The lines above the wheels have a fixed room: with large text they would end up on each other. */
@Composable
internal fun LimitedTextSize(content: @Composable () -> Unit) {
    val density = LocalDensity.current
    val limited = Density(density.density, density.fontScale.coerceAtMost(MAX_FONT_SCALE))
    CompositionLocalProvider(LocalDensity provides limited, content = content)
}

/** A new state only when this set or its values change, so turning is not undone by other snapshots. */
@Composable
private fun rememberLoadState(set: SetToDo): PickerState =
    remember(set.setId, set.load, set.loadOptions) {
        PickerState(set.loadOptions.size, set.loadOptions.indexOf(set.shownLoad), false)
    }

/** A set held for a time: the goal, the seconds to get into position, then the time counting up. */
@Composable
private fun BoxScope.TimedContent(
    state: WorkoutScreenState,
    set: SetToDo,
    side: Dp,
    onConfirm: (load: Double?, reps: Int?) -> Unit,
    onUndo: () -> Unit,
    onStart: () -> Unit,
    onCancel: () -> Unit,
    onLoadTurned: (TurnedLoad) -> Unit,
) {
    SetHeader(set, side, state.hint)
    val timer = set.timer
    when {
        timer == null -> {
            val goal = set.goalS?.let { clockText(it.toLong()) } ?: stringResource(R.string.workout_no_value)
            if (set.weighted) {
                LoadAndTime(set, goal, side, onLoadTurned)
            } else {
                BigTime(goal, Modifier.align(Alignment.Center))
            }
        }
        timer.leadS > 0 ->
            Text(
                timer.leadS.toString(),
                modifier = Modifier.align(Alignment.Center),
                style = MaterialTheme.typography.numeralExtraLarge,
                maxLines = 1,
            )
        else -> BigTime(clockText(timer.heldS), Modifier.align(Alignment.Center))
    }

    when {
        timer == null && state.undo != UndoButton.NONE -> ConfirmButton(state.undo, onConfirm = {}, onUndo = onUndo)
        timer == null -> TimerButton(R.string.workout_start, quiet = false) { if (!state.justBegun) onStart() }
        timer.leadS > 0 -> TimerButton(R.string.workout_cancel, quiet = true) { if (!timer.locked) onCancel() }
        else -> TimerButton(R.string.workout_stop, quiet = false) { onConfirm(set.shownLoad, set.reps) }
    }
}

@Composable
private fun BigTime(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(text, modifier = modifier, style = MaterialTheme.typography.numeralLarge, maxLines = 1)
}

/** The load wheel beside the goal, placed as the two wheels of a set with reps. */
@Composable
private fun BoxScope.LoadAndTime(
    set: SetToDo,
    time: String,
    side: Dp,
    onLoadTurned: (TurnedLoad) -> Unit,
) {
    val loadState = rememberLoadState(set)
    FollowLoad(set, loadState, onLoadTurned)
    val loadText = rememberLoadText(set)
    val width = side * PICKER_WIDTH
    Column(modifier = Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
        Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            PickerLabel(set.loadLabel, width)
            Spacer(Modifier.width(width))
        }
        Row(
            horizontalArrangement = Arrangement.spacedBy(2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            PickerGroup(
                selectedPickerState = loadState,
                // It would take the whole width otherwise.
                modifier = Modifier.width(width).height(side * PICKER_HEIGHT),
                autoCenter = false,
            ) {
                PickerGroupItem(
                    pickerState = loadState,
                    selected = true,
                    onSelected = {},
                    modifier = Modifier.width(width),
                    contentDescription = { "${set.loadLabel}: ${loadText(loadState.selectedOptionIndex)}" },
                ) { index, selected -> PickerValue(loadText(index), selected) }
            }
            // Half the screen is left to it: smaller than alone.
            val style =
                if (time.length > LONG_VALUE) {
                    MaterialTheme.typography.numeralSmall
                } else {
                    MaterialTheme.typography.numeralMedium
                }
            Text(time, modifier = Modifier.width(width), style = style, textAlign = TextAlign.Center, maxLines = 1)
        }
    }
}

/** Start, Cancel (grey, as undo) or Stop. */
@Composable
internal fun BoxScope.TimerButton(
    label: Int,
    quiet: Boolean,
    onClick: () -> Unit,
) {
    EdgeButton(
        onClick = onClick,
        buttonSize = EdgeButtonSize.Small,
        colors = if (quiet) quietButtonColors() else ButtonDefaults.buttonColors(),
        modifier = Modifier.align(Alignment.BottomCenter),
    ) {
        Text(stringResource(label), maxLines = 1)
    }
}

@Composable
internal fun quietButtonColors() =
    ButtonDefaults.buttonColors(
        containerColor = MaterialTheme.colorScheme.surfaceContainer,
        contentColor = MaterialTheme.colorScheme.error,
    )

/** Which exercise of a superset or circuit this is; nothing for one on its own. */
@Composable
internal fun GroupLine(set: SetToDo) {
    set.group?.let {
        Text(
            it,
            fontSize = 11.sp,
            lineHeight = 12.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
        )
    }
}

/** Empties along the edge as the rest goes by. */
@Composable
internal fun RestRing(
    rest: RestCountdown,
    startAngle: Float,
    endAngle: Float,
    color: Color,
) = EdgeRing(rest.fraction, startAngle, endAngle, color)

/** A ring along the edge, filled clockwise from [startAngle]. */
@Composable
internal fun EdgeRing(
    fraction: Float,
    startAngle: Float,
    endAngle: Float,
    color: Color,
) {
    CircularProgressIndicator(
        progress = { fraction },
        modifier = Modifier.fillMaxSize().padding(2.dp),
        startAngle = startAngle,
        endAngle = endAngle,
        strokeWidth = 4.dp,
        colors =
            ProgressIndicatorDefaults.colors(
                indicatorColor = color,
                trackColor = MaterialTheme.colorScheme.outline,
            ),
    )
}

/** Reports the reps turned by hand, so that they outlive this screen (ambient mode). */
@Composable
private fun FollowReps(
    set: SetToDo,
    repsState: PickerState,
    onRepsTurned: (TurnedReps) -> Unit,
) {
    val turned by rememberUpdatedState(onRepsTurned)
    LaunchedEffect(repsState) {
        // The first value is the one the wheel was built with.
        snapshotFlow { repsState.selectedOptionIndex }.drop(1).collect { index ->
            turned(TurnedReps(set.setId, set.reps, set.repsOptions.getOrNull(index)))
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
    val none = stringResource(R.string.workout_no_value)
    val loadText = rememberLoadText(set)
    val repsText = { index: Int -> set.repsOptions.getOrNull(index)?.toString() ?: none }
    val width = side * PICKER_WIDTH
    Column(
        modifier = Modifier.align(Alignment.Center),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            if (set.weighted) PickerLabel(set.loadLabel, width)
            if (!set.noReps) PickerLabel(set.repsLabel, width)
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
private fun rememberLoadText(set: SetToDo): (Int) -> String {
    val locale = LocalConfiguration.current.locales[0]
    val format = remember(locale) { NumberFormat.getNumberInstance(locale).apply { isGroupingUsed = false } }
    val none = stringResource(R.string.workout_no_value)
    return { index -> set.loadOptions.getOrNull(index)?.let(format::format) ?: none }
}

@Composable
private fun PickerLabel(
    text: String,
    width: Dp,
) {
    Text(
        text,
        modifier = Modifier.width(width),
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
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
internal fun BoxScope.ConfirmButton(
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
                quietButtonColors()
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
    // Without a workout only the missing permission is said here: the rest is in RoutineScreens.kt.
    val message = stringResource(if (state.hasWorkout) R.string.workout_complete else R.string.workout_permission)
    Column(
        modifier = Modifier.align(Alignment.Center).width(side * MESSAGE_WIDTH),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(message, style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center)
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
 * At the very top, small and grey: the heart rate and the time of day, and a dot when the phone is gone. The row
 * stays centred, and nothing below moves.
 */
@Composable
internal fun BoxScope.TopLine(
    state: WorkoutScreenState,
    side: Dp,
) {
    LimitedTextSize {
        Row(
            modifier = Modifier.align(Alignment.TopCenter).padding(top = side * TOP_LINE),
            horizontalArrangement = Arrangement.spacedBy(TOP_GAP),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (state.hasWorkout && !state.connected) NotConnectedDot()
            val bpm = state.bpm
            if (bpm != null) {
                TopText(
                    stringResource(R.string.workout_bpm, bpm),
                    stringResource(R.string.workout_bpm_description, bpm),
                )
            } else if (state.heartMissing) {
                TopText(
                    stringResource(R.string.workout_bpm_missing),
                    stringResource(R.string.workout_bpm_missing_description),
                )
            }
            TopText(state.time, state.time)
        }
    }
}

@Composable
private fun TopText(
    text: String,
    description: String,
) {
    Text(
        text,
        modifier = Modifier.semantics { contentDescription = description },
        fontSize = 11.sp,
        lineHeight = 12.sp,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        maxLines = 1,
    )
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

/**
 * The target of a set. That of a timed one is its goal, not said again while the goal stands large below it
 * ([atRest]).
 */
private fun targetText(
    set: SetToDo,
    atRest: Boolean,
): String? =
    when {
        !set.timed -> set.target
        atRest -> null
        else -> set.goalS?.let { clockText(it.toLong()) }
    }

internal fun clockText(seconds: Long): String =
    "%d:%02d".format(
        seconds / SECONDS_PER_MINUTE,
        seconds % SECONDS_PER_MINUTE,
    )

/** Set, target and the countdown, on one line. */
@Composable
private fun statusLine(set: SetToDo): AnnotatedString {
    val rest = set.rest?.let { restText(it) }
    val restStyle =
        SpanStyle(
            fontFamily = BarlowSemiCondensed,
            fontWeight = FontWeight.Bold,
            color = if (set.rest?.leftS == 0L) WearColors.accentText else Color.Unspecified,
        )
    val labelStyle = SpanStyle(color = if (set.warmup) WearColors.warm else Color.Unspecified)
    val parts =
        listOf(set.label to labelStyle, targetText(set, set.timer == null) to SpanStyle(), rest to restStyle)
            .filter { !it.first.isNullOrEmpty() }
    return buildAnnotatedString {
        parts.forEachIndexed { index, (text, style) ->
            if (index > 0) append(" · ")
            withStyle(style) { append(text.orEmpty()) }
        }
    }
}

@Composable
private fun restText(rest: RestCountdown): String =
    if (rest.leftS == 0L) {
        stringResource(R.string.workout_rest_over)
    } else {
        clockText(rest.leftS)
    }

/** Load and reps on one line, or null for an exercise with neither. */
@Composable
private fun ambientValues(set: SetToDo): String? {
    val locale = LocalConfiguration.current.locales[0]
    val format = NumberFormat.getNumberInstance(locale).apply { isGroupingUsed = false }
    val none = stringResource(R.string.workout_no_value)
    val reps = set.shownReps?.toString() ?: none
    val load = set.shownLoad?.let(format::format) ?: none
    return when {
        set.noReps -> load.takeIf { set.weighted }
        set.weighted -> "$load × $reps"
        else -> reps
    }
}

/** Wrist down: black and little light, nothing to press. The rest and a running time count here too. */
@Composable
fun AmbientWorkoutScreen(state: WorkoutScreenState) {
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
        state.set?.takeIf(::hasAmbientCardio)?.let {
            AmbientCardioContent(state, it, maxWidth)
            return@BoxWithConstraints
        }
        // Drawn once a minute outside a rest: a missing heart rate may be back by then.
        TopLine(state.copy(heartMissing = false), maxWidth)
        val set = state.set
        val rest = set?.rest
        if (rest != null && rest.leftS > 0) {
            RestRing(rest, startAngle = -90f, endAngle = 270f, color = MaterialTheme.colorScheme.primaryDim)
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(24.dp)) {
            if (set == null) {
                val message =
                    when {
                        !state.hasWorkout -> R.string.workout_permission
                        state.canFinish -> R.string.complete_all
                        else -> R.string.workout_complete
                    }
                Text(
                    stringResource(message),
                    color = Color.White,
                    textAlign = TextAlign.Center,
                )
                return@Column
            }
            Text(
                listOf(set.label, targetText(set, atRest = false)).filterNot { it.isNullOrEmpty() }.joinToString(" · "),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                style = MaterialTheme.typography.labelMedium,
                maxLines = 1,
            )
            GroupLine(set)
            Text(
                set.exercise,
                color = Color.White,
                fontFamily = BarlowSemiCondensed,
                fontWeight = FontWeight.Bold,
                maxLines = 2,
                textAlign = TextAlign.Center,
            )
            ambientValues(set)?.let { Text(it, color = Color.White, style = MaterialTheme.typography.numeralSmall) }
            set.timer?.let {
                Text(
                    if (it.leadS > 0) it.leadS.toString() else clockText(it.heldS),
                    color = Color.White,
                    style = MaterialTheme.typography.numeralMedium,
                )
            }
            rest?.let {
                Text(
                    restText(it),
                    color = if (it.leftS == 0L) WearColors.accentText else Color.White,
                    style = MaterialTheme.typography.numeralSmall,
                )
            }
        }
    }
}
