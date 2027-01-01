// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ProgressIndicatorDefaults
import androidx.wear.compose.material3.drawCircularProgressIndicator
import kotlinx.coroutines.delay
import kotlin.coroutines.coroutineContext

/** Open at the bottom, where the button is; the same with the wrist down, so that the ring never jumps. */
private const val RING_START = 130f
private const val RING_END = 50f
private val RING_WIDTH = 4.dp

/** About half a pixel of a usual rest: it looks continuous with a third of the frames. */
private const val FLOW_STEP_MS = 50L
private const val WAKE_MS = 250

/**
 * Empties along the edge as the rest goes by: it flows while the watch is in use, and moves once a second with the
 * wrist down ([dimmed]) or with the animations off.
 */
@Composable
internal fun RestRing(
    rest: RestCountdown,
    dimmed: Boolean = false,
) {
    val colors = MaterialTheme.colorScheme
    if (dimmed) {
        EdgeRing(colors.primaryDim) { rest.fraction }
        return
    }
    val latest by rememberUpdatedState(rest)
    val left = remember { mutableFloatStateOf(rest.fractionAt(System.currentTimeMillis())) }
    LaunchedEffect(rest.endMs, rest.totalS) {
        val flows = coroutineContext[MotionDurationScale]?.scaleFactor != 0f
        do {
            left.floatValue = if (flows) latest.fractionAt(System.currentTimeMillis()) else latest.fraction
            delay(FLOW_STEP_MS)
        } while (latest.leftS > 0)
        left.floatValue = 0f
    }
    EdgeRing(colors.primary) { left.floatValue }
}

/**
 * A ring along the edge, filled clockwise. Drawn here and not with `CircularProgressIndicator`, which goes on reading
 * the first function it was given: a ring given plain values stood still until the screen was made again.
 */
@Composable
internal fun EdgeRing(
    color: Color,
    fraction: () -> Float,
) {
    val colors =
        ProgressIndicatorDefaults.colors(indicatorColor = color, trackColor = MaterialTheme.colorScheme.outline)
    Canvas(Modifier.fillMaxSize().padding(2.dp)) {
        drawCircularProgressIndicator(
            progress = fraction(),
            colors = colors,
            strokeWidth = RING_WIDTH,
            startAngle = RING_START,
            endAngle = RING_END,
        )
    }
}

/**
 * When the wrist comes up the screen fades in. A rest keeps its places, so it only grows brighter over the dimmed
 * screen; else the ring, if any, stays as it is and the numbers fade in at their new places.
 */
@Composable
internal fun FadesInOnWaking(
    ambient: Boolean,
    screen: WorkoutScreenState,
    content: @Composable () -> Unit,
) {
    val opened = remember { booleanArrayOf(false) }
    // From the first frame: nothing may flash at full light before it fades in.
    val shown =
        remember(ambient) {
            Animatable(if (opened[0] && !ambient) 0f else 1f).also { opened[0] = true }
        }
    LaunchedEffect(shown) { shown.animateTo(1f, tween(WAKE_MS)) }
    val fading by remember(shown) { derivedStateOf { shown.value < 1f } }
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        val inPlace = screen.set?.resting == true
        if (fading && inPlace) AmbientWorkoutScreen(screen)
        Box(Modifier.fillMaxSize().graphicsLayer { alpha = shown.value }) { content() }
        val ring = screen.set?.takeUnless { inPlace || it.cardio?.running == true }?.rest
        if (fading && ring != null && ring.leftS > 0) RestRing(ring)
    }
}
