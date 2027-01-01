// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitHorizontalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.horizontalDrag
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
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentHeight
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
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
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
import androidx.compose.ui.text.rememberTextMeasurer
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
import io.github.lifttracker.core.watch.NextExercise
import io.github.lifttracker.core.watch.WatchList
import kotlinx.coroutines.flow.drop
import java.text.NumberFormat

internal const val TEXT_WIDTH = 0.66f
private const val MESSAGE_WIDTH = 0.76f
private const val PICKER_WIDTH = 0.42f
private const val PICKER_HEIGHT = 0.33f
private const val LONG_VALUE = 4
private const val SECONDS_PER_MINUTE = 60
private const val TOP_LINE = 0.035f
internal const val HEADER_TOP = 0.095f
private const val HINT_WIDTH = 0.6f
private const val MAX_FONT_SCALE = 1f
private val DOT = 6.dp
private val TOP_GAP = 6.dp
private const val THEN_WIDTH = 0.76f
private const val AMBIENT_VALUES_WIDTH = 0.86f

/** What the button takes at the bottom. */
internal val BOTTOM_ROOM = 59.dp
private val THEN_AIR = 2.dp
internal val ROOMY_SIDE = 200.dp

/** The empty top of the names over the wheels. */
private val OVERLAP_UNSEEN = 4.dp
private val AMBIENT_PADDING = 24.dp
internal val THEN_HEIGHT = 14.dp

/** Of the lines on top, of the one of a superset, and of the names over the wheels. */
internal val HEADER_ROOM = 37.dp
internal val GROUP_ROOM = 12.dp
private val LABEL_ROOM = 16.dp

/** Heights of the lines of a tight header, and what they save together. */
private val TIGHT_STATUS = 15.dp
private val TIGHT_GROUP = 11.dp
private val TIGHT_NAME = 16.dp
internal val TIGHT_SAVED = 6.dp
private val SWIPE_LEAST = 30.dp
private const val FADE_OUTSIDE = 1.8f

/** Past half the window, what is left of the values around: no more, or a turn would take a long drag. */
private val NEIGHBOUR_REACH = 18.dp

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
    onList: () -> Unit = {},
    onNumbers: (setId: String?) -> Unit = {},
    onPictureGone: (setId: String) -> Unit = {},
) {
    // Just back from the list, which closed by itself: the finger may still be on its way.
    val taps = !state.listJustClosed
    val confirm = { load: Double?, reps: Int? -> if (taps) onConfirm(load, reps) }
    val undo = { if (taps) onUndo() }
    val start = { if (taps) onStart() }
    val cancel = { if (taps) onCancel() }
    val openList = onList.takeIf { state.hasWorkout }
    CompositionLocalProvider(
        LocalOpenList provides openList,
        LocalAskNumbers provides onNumbers,
        LocalPictureGone provides onPictureGone,
    ) {
        BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black).swipeLeft(openList)) {
            val side = maxWidth
            val set = state.set
            when {
                set?.cardio != null ->
                    CardioContent(state, set, set.cardio, side, confirm, undo, start)
                set?.timed == true -> TimedContent(state, set, side, confirm, undo, start, cancel, onLoadTurned)
                set != null -> SetContent(state, set, side, confirm, undo, onRepsTurned, onLoadTurned)
                state.hasWorkout && state.canFinish -> CompleteContent(state, side, undo, onFinish)
                else -> MessageContent(state, side, undo, onMore)
            }
            // A cardio set draws its own: what it says depends on what is large below it.
            if (set?.cardio == null) TopLine(state, side)
        }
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

    val picture = rememberPictureProgress(set)
    SetHeader(set, side, hintText(state), picture)
    val wheels = set.weighted || !set.noReps
    RestOrNumbers(set, side, hasWheels = wheels, picture) {
        if (wheels) ValuePickers(set, loadState, repsState, side, repsSelected) { repsSelected = it }
    }

    ConfirmButton(
        undo = state.undo,
        onConfirm = {
            if (state.justBegun || state.listJustClosed) return@ConfirmButton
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

/** The rest along the edge, on top the set and the exercise, and above the button the exercise that follows. */
@Composable
private fun BoxScope.SetHeader(
    set: SetToDo,
    side: Dp,
    hint: Int?,
    picture: () -> Float,
) {
    // Open at the bottom, where the button is.
    set.rest?.let { RestRing(it, startAngle = 130f, endAngle = 50f, color = MaterialTheme.colorScheme.primary) }
    set.next?.let { ThenLine(it, side, Modifier.underPicture(set.pictureUp, picture)) }
    LimitedTextSize {
        Column(
            modifier =
                Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = side * HEADER_TOP)
                    .width(side * TEXT_WIDTH)
                    .offersList(),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // A hint takes the place of lines above the wheels: neither numbers nor button move.
            if (hint == R.string.finish_hint) {
                Text(
                    stringResource(hint),
                    // Clear of the rest along the edge.
                    modifier = Modifier.width(side * HINT_WIDTH),
                    style = MaterialTheme.typography.labelMedium,
                    textAlign = TextAlign.Center,
                    maxLines = 3,
                )
                return@Column
            }
            val tight = tightHeader(set, side)
            Text(
                statusLine(set, withRest = !set.resting),
                // Where it always is, under the time of day: only what follows it moves up.
                modifier = if (tight) Modifier.tightLine(TIGHT_STATUS, Alignment.Top) else Modifier,
                style = MaterialTheme.typography.labelMedium,
                maxLines = 1,
            )
            // The one on the list leaves the line on the set: only group and name give way.
            if (hint != null) {
                Text(
                    stringResource(hint),
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp, lineHeight = 12.sp),
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                )
                return@Column
            }
            GroupLine(set, if (tight) Modifier.tightLine(TIGHT_GROUP) else Modifier)
            Text(
                set.exercise,
                style = MaterialTheme.typography.titleSmall,
                fontFamily = BarlowSemiCondensed,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                // Nothing moves beside the time of the rest.
                modifier =
                    (if (tight) Modifier.tightLine(TIGHT_NAME) else Modifier)
                        .then(if (set.resting) Modifier else Modifier.basicMarquee()),
            )
        }
    }
}

/**
 * On a small screen the three lines of a superset are set closer, which leaves the time of the rest room. The same
 * after the rest, so that nothing moves then.
 */
internal fun tightHeader(
    set: SetToDo,
    side: Dp,
): Boolean = set.group != null && side < ROOMY_SIDE

/** A line lower than the letters of its font would need: what goes past it is empty. */
private fun Modifier.tightLine(
    height: Dp,
    align: Alignment.Vertical = Alignment.CenterVertically,
): Modifier = height(height).wrapContentHeight(align, unbounded = true)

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
    val picture = rememberPictureProgress(set)
    SetHeader(set, side, hintText(state), picture)
    val timer = set.timer
    RestOrNumbers(set, side, hasWheels = timer == null && set.weighted, picture) {
        TimedMiddle(set, side, onLoadTurned)
    }

    when {
        timer == null && state.undo != UndoButton.NONE -> ConfirmButton(state.undo, onConfirm = {}, onUndo = onUndo)
        timer == null -> TimerButton(R.string.workout_start, quiet = false) { if (!state.justBegun) onStart() }
        timer.leadS > 0 -> TimerButton(R.string.workout_cancel, quiet = true) { if (!timer.locked) onCancel() }
        else -> TimerButton(R.string.workout_stop, quiet = false) { onConfirm(set.shownLoad, set.reps) }
    }
}

/** The goal, the seconds to get into position or the time counting up. */
@Composable
private fun BoxScope.TimedMiddle(
    set: SetToDo,
    side: Dp,
    onLoadTurned: (TurnedLoad) -> Unit,
) {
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
    val wheels = wheels(set, side)
    Column(modifier = wheels.modifier, horizontalAlignment = Alignment.CenterHorizontally) {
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
                modifier = Modifier.width(width).wheelRoom(wheels),
                autoCenter = false,
            ) {
                PickerGroupItem(
                    pickerState = loadState,
                    selected = true,
                    onSelected = {},
                    modifier = Modifier.width(width),
                    contentDescription = { "${set.loadLabel}: ${loadText(loadState.selectedOptionIndex)}" },
                    verticalSpacing = wheels.spacing,
                ) { index, selected -> PickerValue(loadText(index), selected) }
            }
            // Half the screen is left to it: smaller than alone, and not taller than shorter wheels.
            val style =
                if (time.length > LONG_VALUE || wheels.shrunk) {
                    MaterialTheme.typography.numeralSmall
                } else {
                    MaterialTheme.typography.numeralMedium
                }
            Text(time, modifier = Modifier.width(width), style = style, textAlign = TextAlign.Center, maxLines = 1)
        }
    }
}

/** Where the wheels stand, and how tall they are. */
private data class Wheels(
    val modifier: Modifier,
    val height: Dp,
    /** Between a value and its neighbours. */
    val spacing: Dp = 0.dp,
    /** A window on the chosen value: the ones around it do not fit whole, and are not shown. */
    val shrunk: Boolean = false,
)

/**
 * A short window is cut out of taller wheels: their fade, a third of their height at each end, stays off the chosen
 * value, and the ones around it are pushed outside.
 */
private fun Modifier.wheelRoom(wheels: Wheels): Modifier =
    if (wheels.shrunk) {
        height(wheels.height)
            .clipToBounds()
            // The clip takes the size of the layout inside it: this one keeps the height of the window.
            .wrapContentHeight(unbounded = true)
            .height(wheels.height * FADE_OUTSIDE)
    } else {
        height(wheels.height)
    }

/**
 * In the middle. With the line on the next exercise under them, where the name of an exercise of a superset would
 * reach them, and on a small screen, they take what is left between the name and what is below.
 */
private fun BoxScope.wheels(
    set: SetToDo,
    side: Dp,
): Wheels {
    val usual = side * PICKER_HEIGHT
    val small = side < ROOMY_SIDE
    // On a small screen the room of the superset line is always kept: a hint needs it, and nothing moves.
    val group = if (set.group == null && !small) 0.dp else GROUP_ROOM
    val top = side * HEADER_TOP + HEADER_ROOM + group
    val fitsInMiddle = top - (side - usual - LABEL_ROOM) / 2 <= OVERLAP_UNSEEN
    if (set.next == null && fitsInMiddle && !small) return Wheels(Modifier.align(Alignment.Center), usual)
    val below = if (set.next == null) 0.dp else THEN_HEIGHT + thenAir(side)
    val room = side - BOTTOM_ROOM - below - top - LABEL_ROOM
    val height = minOf(usual, room)
    return Wheels(
        Modifier.align(Alignment.TopCenter).padding(top = top + (room - height) / 2),
        height,
        spacing = (height / 2 - NEIGHBOUR_REACH).coerceAtLeast(0.dp),
        shrunk = true,
    )
}

/** Between the line on the next exercise and the button, where there is room for it. */
internal fun thenAir(side: Dp): Dp = if (side < ROOMY_SIDE) 0.dp else THEN_AIR

/** "Then A2 Pull-up", just above the button: the name gives way, never the place. */
@Composable
private fun BoxScope.ThenLine(
    next: NextExercise,
    side: Dp,
    modifier: Modifier = Modifier,
) {
    val then =
        next.place?.let { stringResource(R.string.workout_then_place, it) } ?: stringResource(R.string.workout_then)
    LimitedTextSize {
        Row(
            modifier =
                modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = BOTTOM_ROOM + thenAir(side))
                    .widthIn(max = side * THEN_WIDTH)
                    .semantics(mergeDescendants = true) {},
            horizontalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            val style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp, lineHeight = 14.sp)
            Text(then, style = style, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
            Text(
                next.name,
                modifier = Modifier.weight(1f, fill = false),
                style = style,
                // Not a second title.
                fontWeight = FontWeight.Normal,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/** What stands in place of the lines on top, if anything. */
internal fun hintText(state: WorkoutScreenState): Int? =
    when {
        state.hint -> R.string.finish_hint
        state.listHint -> R.string.list_hint
        else -> null
    }

/** A swipe to the left; the one to the right is left to the box that dismisses the screen. */
@Composable
private fun Modifier.swipeLeft(onSwipe: (() -> Unit)?): Modifier {
    if (onSwipe == null) return this
    val swiped by rememberUpdatedState(onSwipe)
    return pointerInput(Unit) {
        val least = SWIPE_LEAST.toPx()
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false)
            var moved = 0f
            val start =
                awaitHorizontalTouchSlopOrCancellation(down.id) { change, over ->
                    if (over < 0) {
                        change.consume()
                        moved = over
                    }
                } ?: return@awaitEachGesture
            val lifted =
                horizontalDrag(start.id) {
                    moved += it.positionChange().x
                    it.consume()
                }
            if (lifted && moved <= -least) swiped()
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
internal fun GroupLine(
    set: SetToDo,
    modifier: Modifier = Modifier,
) {
    set.group?.let {
        Text(
            it,
            modifier = modifier,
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
    val wheels = wheels(set, side)
    Column(
        modifier = wheels.modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            if (set.weighted) PickerLabel(set.loadLabel, width)
            if (!set.noReps) PickerLabel(set.repsLabel, width)
        }
        PickerGroup(
            selectedPickerState = if (loadActive) loadState else repsState,
            modifier = Modifier.wheelRoom(wheels),
            autoCenter = false,
        ) {
            if (set.weighted) {
                PickerGroupItem(
                    pickerState = loadState,
                    selected = loadActive,
                    onSelected = { onRepsSelected(false) },
                    modifier = Modifier.width(width),
                    contentDescription = { "${set.loadLabel}: ${loadText(loadState.selectedOptionIndex)}" },
                    verticalSpacing = wheels.spacing,
                ) { index, selected -> PickerValue(loadText(index), selected) }
            }
            if (!set.noReps) {
                PickerGroupItem(
                    pickerState = repsState,
                    selected = !loadActive,
                    onSelected = { onRepsSelected(true) },
                    modifier = Modifier.width(width),
                    contentDescription = { "${set.repsLabel}: ${repsText(repsState.selectedOptionIndex)}" },
                    verticalSpacing = wheels.spacing,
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
        modifier = Modifier.align(Alignment.Center).width(side * MESSAGE_WIDTH).offersList(),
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

/** Set, target and the countdown, on one line; not the countdown while it stands large below. */
@Composable
private fun statusLine(
    set: SetToDo,
    withRest: Boolean,
): AnnotatedString {
    val rest = set.rest?.takeIf { withRest }?.let { restText(it) }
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

/**
 * Load and reps on one line, or nothing for an exercise with neither. With their units, smaller than the numbers,
 * where they fit on it, if need be with smaller numbers; else the numbers alone.
 */
@Composable
private fun AmbientValues(
    set: SetToDo,
    width: Dp,
) {
    if (set.noReps && !set.weighted) return
    val measurer = rememberTextMeasurer()
    val room = with(LocalDensity.current) { width.roundToPx() }
    // "reps" of "reps each side": there is no room for more.
    val word = set.repsLabel.substringBefore(' ')
    val withUnits = valuesText(set, MaterialTheme.typography.labelMedium.toSpanStyle(), word)
    val numbers = MaterialTheme.typography.numeralSmall
    val fitting =
        listOf(numbers, MaterialTheme.typography.numeralExtraSmall).firstOrNull {
            measurer.measure(withUnits, it, softWrap = false, maxLines = 1).size.width <= room
        }
    Text(
        if (fitting == null) valuesText(set, null, word) else withUnits,
        modifier = Modifier.requiredWidth(width),
        color = Color.White,
        style = fitting ?: numbers,
        textAlign = TextAlign.Center,
    )
}

/** "22 kg × 10 reps" with the units in [unit], or "22 × 10" without one. An unknown value has no unit. */
@Composable
internal fun valuesText(
    set: SetToDo,
    unit: SpanStyle?,
    repsLabel: String,
): AnnotatedString {
    val locale = LocalConfiguration.current.locales[0]
    val format = NumberFormat.getNumberInstance(locale).apply { isGroupingUsed = false }
    val none = stringResource(R.string.workout_no_value)
    val load = set.shownLoad
    val reps = set.shownReps
    val repsUnit = if (reps == 1) WatchList.singular(repsLabel) else repsLabel
    return buildAnnotatedString {
        fun value(
            number: String?,
            label: String,
        ) {
            append(number ?: none)
            if (unit != null && number != null && label.isNotEmpty()) withStyle(unit) { append("\u00A0$label") }
        }
        if (set.weighted) value(load?.let(format::format), set.loadLabel.substringBefore(' '))
        if (!set.noReps) {
            if (set.weighted) append(" × ")
            value(reps?.toString(), repsUnit)
        }
    }
}

/** Wrist down: black and little light, nothing to press. The rest and a running time count here too. */
@Composable
fun AmbientWorkoutScreen(state: WorkoutScreenState) {
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
        val side = maxWidth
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
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(AMBIENT_PADDING)) {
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
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
            )
            // Wider than the rest: it is in the middle of the round screen.
            AmbientValues(set, side * AMBIENT_VALUES_WIDTH)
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
