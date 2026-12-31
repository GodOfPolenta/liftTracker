// SPDX-License-Identifier: AGPL-3.0-or-later
@file:Suppress("MagicNumber") // The places are those of the drawing.

package io.github.lifttracker.wear

import android.os.SystemClock
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import java.math.RoundingMode
import java.text.NumberFormat

/** The screen the sizes below are meant for, in dp; on others they grow and shrink with it. */
private const val DRAWN_SIDE = 225f

/** What the button takes at the bottom, whatever the screen: the lines above it have to fit in the rest. */
private const val BUTTON_ROOM = 59f
private const val NAME_WIDTH = 0.66f
private const val HINT_TEXT_WIDTH = 0.62f
private const val VALUE_WIDTH = 0.86f
private const val SECONDS_PER_MINUTE = 60
private const val HEART_SIZE = 0.42f

/** The label of an only set, which says nothing on cardio. */
private const val ONLY_SET = "1/1"

/** Where a line stands, from the top, and its size, on a screen [DRAWN_SIDE] wide. */
private data class Place(
    val center: Float,
    val size: Float,
)

private val STATUS = Place(32f, 13f)
private val NAME = Place(50f, 15f)
private val HINT = Place(41f, 13f)
private val BIG = Place(99f, 66f)
private val UNDER = Place(146f, 18f)

/** Smaller, to make room for the time under a distance. */
private val BIG_OVER_TWO = Place(93f, 62f)
private val UNDER_FIRST = Place(133f, 18f)
private val UNDER_SECOND = Place(151f, 13f)
private val BIG_TIME = Place(102f, 62f)
private val AMBIENT_BIG = Place(108f, 56f)
private val AMBIENT_UNDER = Place(152f, 18f)

/**
 * A set of a cardio exercise: the heart rate large, how far the goal is, and "Start" or "Stop". Between two
 * sets the time left of the rest takes the large place.
 */
@Composable
internal fun BoxScope.CardioContent(
    state: WorkoutScreenState,
    set: SetToDo,
    cardio: CardioState,
    side: Dp,
    onStop: (load: Double?, reps: Int?) -> Unit,
    onUndo: () -> Unit,
    onStart: () -> Unit,
) {
    // Gone with another set, or when the recording ends or the time stops.
    var question by remember(set.setId, set.recording, cardio.running) { mutableStateOf<StopQuestion?>(null) }
    question?.let {
        StopQuestionContent(
            question = it,
            side = side,
            onStop = {
                question = null
                onStop(set.shownLoad, set.reps)
            },
            onGoOn = { question = null },
        )
        TopLine(state, side)
        return
    }

    val rest = set.rest?.takeUnless { cardio.running }
    val counting = rest != null && rest.leftS > 0
    val bpm = state.bpm.takeUnless { counting }
    CardioRing(cardio, rest)
    LimitedTextSize {
        CardioHeader(set, cardio, rest, hintText(state), side)
        when {
            rest != null && counting -> Big(clockText(rest.leftS), side, BIG_TIME)
            bpm != null -> HeartAndGoal(bpm, cardio, side)
            else -> TimeAndGoal(cardio, side)
        }
    }

    CardioButton(
        state = state,
        running = cardio.running,
        onStop = {
            if (!cardio.locked &&
                !state.listJustClosed
            ) {
                question = StopQuestion(SystemClock.elapsedRealtime())
            }
        },
        onUndo = onUndo,
        onStart = onStart,
    )
    // Only the time of day beside a large heart rate.
    TopLine(if (bpm != null) state.copy(bpm = null, heartMissing = false) else state, side)
}

/** The rest empties along the edge; else the goal fills it, open at the bottom where the button is. */
@Composable
private fun CardioRing(
    cardio: CardioState,
    rest: RestCountdown?,
) {
    if (rest != null && rest.leftS > 0) {
        RestRing(rest, startAngle = 130f, endAngle = 50f, color = MaterialTheme.colorScheme.primary)
        return
    }
    val color = if (cardio.reached) WearColors.ok else MaterialTheme.colorScheme.primary
    cardio.ring?.let { EdgeRing(it, startAngle = 130f, endAngle = 50f, color = color) }
}

/** "Stop" while the time runs, else undo for a moment after a confirmation, else "Start". */
@Composable
private fun BoxScope.CardioButton(
    state: WorkoutScreenState,
    running: Boolean,
    onStop: () -> Unit,
    onUndo: () -> Unit,
    onStart: () -> Unit,
) {
    when {
        running -> TimerButton(R.string.workout_stop, quiet = false, onClick = onStop)
        state.undo != UndoButton.NONE -> ConfirmButton(state.undo, onConfirm = {}, onUndo = onUndo)
        else -> TimerButton(R.string.workout_start, quiet = false) { if (!state.justBegun) onStart() }
    }
}

/** The line on the set, or on the goal or the rest, and under it the exercise. */
@Composable
private fun BoxScope.CardioHeader(
    set: SetToDo,
    cardio: CardioState,
    rest: RestCountdown?,
    hint: Int?,
    side: Dp,
) {
    if (hint != null) {
        Line(HINT, side, NAME_WIDTH, lines = 2) { style -> HintText(hint, style, side * HINT_TEXT_WIDTH) }
        return
    }
    val label = set.label.takeUnless { it == ONLY_SET }
    val status =
        when {
            cardio.reached -> colored(stringResource(R.string.workout_goal_reached), WearColors.ok)
            rest != null -> restLine(label, set.warmup, rest)
            label != null -> colored(label, if (set.warmup) WearColors.warm else Color.Unspecified)
            else -> null
        }
    if (status != null) {
        Line(STATUS, side, NAME_WIDTH) { Text(status, style = it, maxLines = 1) }
    } else {
        set.group?.let { group ->
            Line(STATUS, side, NAME_WIDTH) {
                Text(group, style = it, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
            }
        }
    }
    Name(set.exercise, side, Color.Unspecified, Modifier.basicMarquee())
}

@Composable
private fun HintText(
    text: Int,
    style: TextStyle,
    width: Dp,
) {
    // The line it stands on does not bound it: without a width it would not wrap.
    Text(
        stringResource(text),
        modifier = Modifier.width(width),
        style = style,
        textAlign = TextAlign.Center,
        maxLines = 3,
    )
}

@Composable
private fun BoxScope.Name(
    name: String,
    side: Dp,
    color: Color,
    modifier: Modifier = Modifier,
) {
    Line(NAME, side, NAME_WIDTH) {
        Text(
            name,
            modifier = modifier.offersList(),
            style = it.copy(fontFamily = BarlowSemiCondensed, fontWeight = FontWeight.Bold),
            color = color,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun restLine(
    label: String?,
    warmup: Boolean,
    rest: RestCountdown,
): AnnotatedString {
    val over = rest.leftS == 0L
    val word = stringResource(if (over) R.string.workout_rest_over else R.string.workout_rest)
    return buildAnnotatedString {
        if (label != null) {
            withStyle(SpanStyle(color = if (warmup) WearColors.warm else Color.Unspecified)) { append(label) }
            append(" · ")
        }
        withStyle(SpanStyle(color = if (over) WearColors.accentText else Color.Unspecified)) { append(word) }
    }
}

/** The heart rate large, and under it how far along the set is, or what its goal is. */
@Composable
private fun BoxScope.HeartAndGoal(
    bpm: Int,
    cardio: CardioState,
    side: Dp,
) {
    val time = cardio.elapsedS?.takeIf { cardio.running }?.let(::clockText)
    val goalS = cardio.goalS
    val distance = distanceText(cardio)
    val twoLines = cardio.running && goalS == null && distance != null && time != null
    Heart(bpm, side, if (twoLines) BIG_OVER_TWO else BIG, MaterialTheme.colorScheme.onSurface)
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    when {
        !cardio.running -> goalText(cardio)?.let { Under(stringResource(R.string.workout_goal, it), side) }
        goalS != null -> if (time != null) Under(outOf(time, clockText(goalS.toLong()), muted), side)
        distance != null -> {
            Under(distance, side, if (twoLines) UNDER_FIRST else UNDER)
            if (twoLines) Under(colored(time.orEmpty(), muted), side, UNDER_SECOND)
        }
        time != null -> Under(time, side)
    }
}

/** Without a heart rate the time takes its large place. */
@Composable
private fun BoxScope.TimeAndGoal(
    cardio: CardioState,
    side: Dp,
) {
    val time =
        if (cardio.running) cardio.elapsedS?.let(::clockText) else clockText(0)
    Big(time ?: stringResource(R.string.workout_no_value), side, BIG_TIME)
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val goal = goalText(cardio) ?: return
    val distance = distanceText(cardio)
    when {
        !cardio.running -> Under(stringResource(R.string.workout_goal, goal), side)
        distance != null -> Under(distance, side)
        else -> Under(colored(stringResource(R.string.workout_of_goal, goal), muted), side)
    }
}

/** A rest of a cardio set is drawn with the wrist down as any other. */
internal fun hasAmbientCardio(set: SetToDo): Boolean {
    val cardio = set.cardio ?: return false
    return cardio.running || (set.rest?.leftS ?: 0) <= 0
}

/** Wrist down: the heart rate and the minutes or the distance, all grey, drawn once a minute. */
@Composable
internal fun BoxScope.AmbientCardioContent(
    state: WorkoutScreenState,
    set: SetToDo,
    side: Dp,
) {
    val cardio = set.cardio ?: return
    val grey = MaterialTheme.colorScheme.onSurfaceVariant
    val bpm = state.bpm
    cardio.ring?.let {
        EdgeRing(it, startAngle = -90f, endAngle = 270f, color = MaterialTheme.colorScheme.primaryDim)
    }
    TopLine(state.copy(bpm = null, heartMissing = false), side)
    LimitedTextSize {
        val status =
            if (cardio.reached) {
                stringResource(R.string.workout_goal_reached)
            } else {
                set.label.takeUnless { it == ONLY_SET } ?: set.group
            }
        status?.let { Line(STATUS, side, NAME_WIDTH) { style -> Text(it, style = style, color = grey, maxLines = 1) } }
        Name(set.exercise, side, grey)
        bpm?.let { Heart(it, side, AMBIENT_BIG, grey) }
        ambientLine(cardio)?.let { Under(colored(it, grey), side, AMBIENT_UNDER) }
    }
}

/** "12 / 30 min", the distance, or the goal before the start. */
@Composable
private fun ambientLine(cardio: CardioState): String? {
    if (!cardio.running) return goalText(cardio)?.let { stringResource(R.string.workout_goal, it) }
    val minutes = cardio.elapsedS?.let { it / SECONDS_PER_MINUTE }
    val goalS = cardio.goalS
    return when {
        goalS != null ->
            minutes?.let { stringResource(R.string.workout_minutes, "$it / ${goalS / SECONDS_PER_MINUTE}") }
        cardio.distanceM != null -> distanceText(cardio)?.text
        else -> minutes?.let { stringResource(R.string.workout_minutes, it.toString()) }
    }
}

/** The goal as shown: "30:00" or "3 km"; null without one. */
@Composable
private fun goalText(cardio: CardioState): String? {
    cardio.goalS?.let { return clockText(it.toLong()) }
    val goal = cardio.goalM ?: return null
    return "${unitText(goal / cardio.distanceUnitM, 2, RoundingMode.HALF_UP)} ${cardio.distanceLabel}"
}

/** "1,9 / 3 km", or "1,9 km" without a distance goal; null while no distance is known. */
@Composable
private fun distanceText(cardio: CardioState): AnnotatedString? {
    val metres = cardio.distanceM ?: return null
    // Rounded down, so that the goal is not shown before it is reached.
    val covered = unitText(metres / cardio.distanceUnitM, 1, RoundingMode.DOWN)
    val goal = cardio.goalM?.let { unitText(it / cardio.distanceUnitM, 2, RoundingMode.HALF_UP) }
    return if (goal == null) {
        AnnotatedString("$covered ${cardio.distanceLabel}")
    } else {
        outOf(covered, "$goal ${cardio.distanceLabel}", MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun unitText(
    value: Double,
    decimals: Int,
    rounding: RoundingMode,
): String {
    val locale = LocalConfiguration.current.locales[0]
    return NumberFormat
        .getNumberInstance(locale)
        .apply {
            maximumFractionDigits = decimals
            roundingMode = rounding
        }.format(value)
}

private fun colored(
    text: String,
    color: Color,
) = buildAnnotatedString { withStyle(SpanStyle(color = color)) { append(text) } }

/** "12:40 / 30:00", the goal in grey. */
private fun outOf(
    done: String,
    goal: String,
    grey: Color,
) = buildAnnotatedString {
    append(done)
    withStyle(SpanStyle(color = grey)) { append(" / $goal") }
}

/** A heart and the number of beats, read as one. */
@Composable
private fun BoxScope.Heart(
    bpm: Int,
    side: Dp,
    place: Place,
    color: Color,
) {
    val description = stringResource(R.string.workout_bpm_description, bpm)
    val k = drawingScale(side)
    Line(place, side, VALUE_WIDTH) { style ->
        Row(
            modifier = Modifier.clearAndSetSemantics { contentDescription = description },
            horizontalArrangement = Arrangement.spacedBy((5 * k).dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                painterResource(R.drawable.ic_heart),
                contentDescription = null,
                modifier = Modifier.size((place.size * HEART_SIZE * k).dp),
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(bpm.toString(), style = numeral(style), color = color, maxLines = 1)
        }
    }
}

@Composable
private fun BoxScope.Big(
    text: String,
    side: Dp,
    place: Place,
) {
    Line(place, side, VALUE_WIDTH) { Text(text, style = numeral(it), maxLines = 1) }
}

@Composable
private fun BoxScope.Under(
    text: String,
    side: Dp,
    place: Place = UNDER,
) = Under(AnnotatedString(text), side, place)

@Composable
private fun BoxScope.Under(
    text: AnnotatedString,
    side: Dp,
    place: Place = UNDER,
) {
    Line(place, side, VALUE_WIDTH) { Text(text, style = it, maxLines = 1) }
}

private fun numeral(style: TextStyle) = style.copy(fontFamily = BarlowSemiCondensed, fontWeight = FontWeight.Bold)

private fun drawingScale(side: Dp): Float =
    minOf(side.value / DRAWN_SIDE, (side.value - BUTTON_ROOM) / (DRAWN_SIDE - BUTTON_ROOM))

/** A line centred on [place], whatever the other lines hold: nothing moves when one of them appears. */
@Composable
private fun BoxScope.Line(
    place: Place,
    side: Dp,
    widthPart: Float,
    lines: Int = 1,
    content: @Composable (TextStyle) -> Unit,
) {
    val k = drawingScale(side)
    val height = place.size * lines + place.size / 2
    val style =
        MaterialTheme.typography.labelLarge.copy(
            fontSize = (place.size * k).sp,
            lineHeight = (place.size * k).sp,
            letterSpacing = 0.sp,
            lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
        )
    Box(
        Modifier
            .align(Alignment.TopCenter)
            .offset(y = ((place.center - height / 2) * k).dp)
            .width(side * widthPart)
            .height((height * k).dp)
            .wrapContentSize(Alignment.Center, unbounded = true),
    ) {
        content(style)
    }
}
