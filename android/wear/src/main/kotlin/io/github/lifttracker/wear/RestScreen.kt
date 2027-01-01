// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.os.SystemClock
import android.view.accessibility.AccessibilityManager
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.rotary.onPreRotaryScrollEvent
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.LocalContentColor
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import kotlinx.coroutines.delay

/** Sizes of the time left, the largest first. */
private val TIMES = listOf(56.sp, 50.sp, 44.sp, 40.sp)
private val TIMES_SMALL = listOf(48.sp, 42.sp, 36.sp)

/** Digits have nothing below the line: theirs is lower than the letters of the font would need. */
private const val TIME_LINE = 0.85f

/** Between the time and the values, where there is room. */
private val TIME_GAP = 4.dp
private const val VALUES_LINE = 1.1f

/** Kept free on a small screen, so that the values do not touch the line under them. */
private val SMALL_AIR = 3.dp
private const val VALUES_WIDTH = 0.82f

/** Asks for the numbers of a set during its rest; null gives the rest back. */
internal val LocalAskNumbers = staticCompositionLocalOf<(String?) -> Unit> { {} }

/**
 * The middle of the screen: during a rest the time left and what is to be done, then the numbers to change
 * ([numbers]), the one fading into the other. The numbers are there all along, unseen, so that they keep what they
 * show and have the crown.
 */
@Composable
internal fun BoxScope.RestOrNumbers(
    set: SetToDo,
    side: Dp,
    hasWheels: Boolean,
    picture: () -> Float,
    numbers: @Composable BoxScope.() -> Unit,
) {
    // Compose does without the animation when those of the system are turned off.
    val fade = remember(set.setId) { Animatable(if (set.resting) 1f else 0f) }
    LaunchedEffect(fade, set.resting) {
        if (set.resting) fade.snapTo(1f) else fade.animateTo(0f, tween(REST_FADE_MS, easing = LinearEasing))
    }
    val shown = set.resting || fade.value > 0f
    val ask = LocalAskNumbers.current
    val open = { ask(set.setId) }
    var openedMs by remember(set.setId) { mutableStateOf<Long?>(null) }
    val turnsAway = rememberTurnAway(set)
    var touchedMs by remember(set.setId) { mutableLongStateOf(SystemClock.uptimeMillis()) }
    RestReturns(set.numbersAsked, touchedMs) { ask(null) }
    val touches =
        Modifier.pointerInput(set.setId) {
            awaitPointerEventScope {
                while (true) {
                    // Only watched: whoever is under the finger still gets it.
                    awaitPointerEvent(PointerEventPass.Initial)
                    touchedMs = SystemClock.uptimeMillis()
                }
            }
        }
    Box(
        Modifier.fillMaxSize().then(touches).onPreRotaryScrollEvent { event ->
            touchedMs = SystemClock.uptimeMillis()
            if (turnsAway(event.uptimeMillis)) return@onPreRotaryScrollEvent true
            val since = openedMs?.let { event.uptimeMillis - it }
            val swallowed = swallowsTurn(set.resting, since)
            if (set.resting) {
                openedMs = event.uptimeMillis
                open()
            }
            swallowed
        },
    ) {
        Box(Modifier.fillMaxSize().underPicture(set.pictureUp, picture)) {
            Box(
                Modifier
                    .fillMaxSize()
                    .graphicsLayer { alpha = if (set.resting) 0f else numbersAlpha(fade.value) }
                    // Not read out while they cannot be seen.
                    .then(if (set.resting) Modifier.clearAndSetSemantics {} else Modifier),
                content = numbers,
            )
            if (shown) {
                Rest(
                    set,
                    side,
                    { if (set.resting) 1f else restAlpha(fade.value) },
                    open,
                    takesCrown = !hasWheels,
                )
            }
        }
        PictureLayer(set, side, picture, takesCrown = !hasWheels)
    }
}

/** Gives the rest back when the numbers it was left for have not been touched for a while. */
@Composable
private fun RestReturns(
    asked: Boolean,
    touchedMs: Long,
    onReturn: () -> Unit,
) {
    val context = LocalContext.current
    val back by rememberUpdatedState(onReturn)
    LaunchedEffect(asked, touchedMs) {
        if (!asked) return@LaunchedEffect
        val screenReader = context.getSystemService(AccessibilityManager::class.java).isTouchExplorationEnabled
        delay(restReturnsInMs(SystemClock.uptimeMillis() - touchedMs, screenReader) ?: return@LaunchedEffect)
        back()
    }
}

/** One tap target between the lines on top and what is above the button. */
@Composable
private fun BoxScope.Rest(
    set: SetToDo,
    side: Dp,
    fade: () -> Float,
    onOpen: () -> Unit,
    takesCrown: Boolean,
) {
    // Without wheels nothing else would hear the crown.
    val crown = remember { FocusRequester() }
    if (takesCrown && set.resting) LaunchedEffect(crown) { crown.requestFocus() }
    val change = stringResource(R.string.rest_change)
    val tap =
        if (set.resting) {
            Modifier
                .offersList()
                .clickable(interactionSource = null, indication = null, onClickLabel = change, onClick = onOpen)
        } else {
            Modifier
        }
    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            .restPlace(set, side)
            .then(if (takesCrown) Modifier.focusRequester(crown).focusable() else Modifier)
            .then(tap)
            .graphicsLayer { alpha = fade() },
        contentAlignment = Alignment.Center,
    ) {
        val room = maxHeight
        LimitedTextSize { RestValues(set, side, room) }
    }
}

/** Between the lines on top and what is above the button. */
private fun Modifier.restPlace(
    set: SetToDo,
    side: Dp,
): Modifier {
    val below = if (set.next == null) 0.dp else THEN_HEIGHT + thenAir(side)
    return padding(top = middleTop(set, side), bottom = BOTTOM_ROOM + below)
}

/** The rest with the wrist down: the same as with the wrist up, in the same places, in grey and without button. */
@Composable
internal fun BoxScope.DimmedRest(
    set: SetToDo,
    side: Dp,
) {
    CompositionLocalProvider(LocalContentColor provides MaterialTheme.colorScheme.onSurfaceVariant) {
        // The time left stands large below, also when the numbers had been asked for.
        SetHeader(set.copy(resting = true), side, hint = null, picture = { 0f }, dimmed = true)
        BoxWithConstraints(Modifier.fillMaxSize().restPlace(set, side), contentAlignment = Alignment.Center) {
            val room = maxHeight
            LimitedTextSize { RestValues(set, side, room) }
        }
    }
}

@Composable
private fun RestValues(
    set: SetToDo,
    side: Dp,
    room: Dp,
) {
    val small = side < ROOMY_SIDE
    val width = side * VALUES_WIDTH
    val goal = goalText(set)
    val word = MaterialTheme.typography.labelMedium.toSpanStyle()
    val values = goal ?: valuesText(set, word, set.repsLabel)
    val style = valuesStyle(values.toString(), width, small)
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    // Two where even the smallest numbers are wider than the screen.
    val wrap = Constraints(maxWidth = with(density) { side.roundToPx() })
    val lines = measurer.measure(values, style, maxLines = 2, constraints = wrap).lineCount
    val valuesHeight = with(density) { style.lineHeight.toDp() } * lines
    val free = (if (small) room - SMALL_AIR else room) - valuesHeight
    val sizes = if (small) TIMES_SMALL else TIMES
    val heights = with(density) { sizes.map { (it.toDp() * TIME_LINE).value } }
    val chosen = restTimeSize(free.value, heights)
    val timeHeight = heights[chosen].dp
    val time =
        MaterialTheme.typography.numeralMedium.copy(
            fontSize = sizes[chosen],
            lineHeight = sizes[chosen] * TIME_LINE,
            lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
        )
    // A line too many goes past the room, above and below, and is never cut.
    Column(Modifier.wrapContentHeight(unbounded = true), horizontalAlignment = Alignment.CenterHorizontally) {
        // While it goes, the last second shown stays.
        Text(
            clockText(set.rest?.leftS?.coerceAtLeast(1) ?: 1),
            // The line of the font is taller than the digits, and is not given more than they need.
            modifier = Modifier.height(timeHeight).wrapContentHeight(unbounded = true),
            style = time,
            maxLines = 1,
        )
        Spacer(Modifier.height((free - timeHeight).coerceIn(0.dp, TIME_GAP)))
        // Where even the smaller numbers do not fit, two lines rather than a cut.
        Text(values, style = style, textAlign = TextAlign.Center, maxLines = 2)
    }
}

/** "Goal 1:00" of a timed set, after its load if it has one; null for any other. */
@Composable
private fun goalText(set: SetToDo): AnnotatedString? {
    if (!set.timed) return null
    val goal = clockText((set.goalS ?: 0).toLong())
    if (!set.weighted) return AnnotatedString(stringResource(R.string.workout_goal, goal))
    val load = valuesText(set.copy(noReps = true), MaterialTheme.typography.labelMedium.toSpanStyle(), "")
    val after = stringResource(R.string.workout_rest_goal, goal)
    return buildAnnotatedString {
        append(load)
        append(" · ")
        append(after)
    }
}

/** The largest of the numbers of the line that keeps it on one line. */
@Composable
private fun valuesStyle(
    text: String,
    width: Dp,
    small: Boolean,
): TextStyle {
    val measurer = rememberTextMeasurer()
    val room = with(LocalDensity.current) { width.roundToPx() }
    val base = MaterialTheme.typography.numeralExtraSmall
    val sizes =
        (if (small) listOf(17.sp, 16.sp, 14.sp) else listOf(22.sp, 19.sp, 16.sp))
            .map { base.copy(fontSize = it, lineHeight = it * VALUES_LINE) }
    return sizes.firstOrNull { measurer.measure(text, it, softWrap = false, maxLines = 1).size.width <= room }
        ?: sizes.last()
}

/** Where the middle starts, under the lines on top. */
internal fun middleTop(
    set: SetToDo,
    side: Dp,
): Dp {
    val group = if (set.group == null) 0.dp else GROUP_ROOM
    val saved = if (tightHeader(set, side)) TIGHT_SAVED else 0.dp
    return side * HEADER_TOP + HEADER_ROOM + group - saved
}
