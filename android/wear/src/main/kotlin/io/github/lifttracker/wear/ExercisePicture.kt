// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.view.accessibility.AccessibilityManager
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import kotlinx.coroutines.delay

private val PICTURE_MOST = 88.dp

/** Kept free around the picture, so that it touches neither the name nor the button. */
private val PICTURE_AIR = 4.dp

/** The size it comes from and the one it goes to. */
private const val COMES_FROM = 0.8f
private const val GOES_TO = 0.9f

/** Sends the picture of a set away. */
internal val LocalPictureGone = staticCompositionLocalOf<(String) -> Unit> { {} }

/**
 * Which picture has had its turn. Held above the screens of a workout, so that the wrist down or the list never
 * replays one, and none is shown late.
 */
class PictureMemory {
    private var pastSetId by mutableStateOf<String?>(null)
    private var dueSetId: String? = null
    private var upSetId: String? = null

    /** Whether the picture of [set] is up now. Decided at once, so that nothing else is drawn before it. */
    fun shows(
        set: SetToDo?,
        unseen: Boolean,
    ): Boolean {
        // The one that was up gives way for good: to another set, a running time, the wrist down or the list.
        upSetId?.let { if (unseen || set?.setId != it || set.picture == null) gone(it) }
        if (set == null) return false
        if (set.setId != dueSetId) {
            dueSetId = set.setId
            if (picturePast(set, unseen)) pastSetId = set.setId
        }
        val shows = !unseen && showsPicture(set, pastSetId)
        if (shows) upSetId = set.setId
        return shows
    }

    fun gone(setId: String) {
        pastSetId = setId
        upSetId = null
    }
}

/** [screen] with the picture of a new exercise up when it is its time; [hidden] when the set is not on show. */
@Composable
internal fun withPicture(
    screen: WorkoutScreenState,
    memory: PictureMemory,
    hidden: Boolean,
): WorkoutScreenState {
    val context = LocalContext.current
    val screenReader = context.getSystemService(AccessibilityManager::class.java).isTouchExplorationEnabled
    val name = screen.set?.picture
    val known = remember(name) { name != null && hasExerciseIcon(context.assets, name) }
    // Without its file there is nothing to wait for.
    val set = screen.set?.let { if (known) it else it.copy(picture = null) }
    val up = memory.shows(set, unseen = hidden || screenReader)
    val upSetId = set?.setId?.takeIf { up }
    LaunchedEffect(upSetId) {
        if (upSetId == null) return@LaunchedEffect
        delay(PICTURE_MS - PICTURE_OUT_MS)
        memory.gone(upSetId)
    }
    return screen.copy(set = set?.copy(pictureUp = up))
}

/**
 * Whether a turn of the crown at a given time is spent on the picture: it sends it away and changes nothing else,
 * nor does what follows it at once.
 */
@Composable
internal fun rememberTurnAway(set: SetToDo): (uptimeMs: Long) -> Boolean {
    var sentAwayMs by remember(set.setId) { mutableStateOf<Long?>(null) }
    val gone = LocalPictureGone.current
    return { uptimeMs ->
        if (set.pictureUp) {
            sentAwayMs = uptimeMs
            gone(set.setId)
            true
        } else {
            swallowsTurn(resting = false, sinceOpenedMs = sentAwayMs?.let { uptimeMs - it })
        }
    }
}

/**
 * From 0, no picture, to 1, the picture whole. With the animations of the system turned off Compose goes there at
 * once.
 */
@Composable
internal fun rememberPictureProgress(set: SetToDo): () -> Float {
    val progress = remember(set.setId) { Animatable(0f) }
    LaunchedEffect(progress, set.pictureUp) {
        if (set.pictureUp) {
            progress.animateTo(1f, tween(PICTURE_IN_MS))
        } else {
            progress.animateTo(0f, tween(PICTURE_OUT_MS, easing = LinearEasing))
        }
    }
    return { progress.value }
}

/** What the picture stands in place of: unseen and not read out while it is up, then fading in as it goes. */
internal fun Modifier.underPicture(
    up: Boolean,
    progress: () -> Float,
): Modifier =
    graphicsLayer { alpha = if (up) 0f else 1f - progress() }
        .then(if (up) Modifier.clearAndSetSemantics {} else Modifier)

/** Over all that is between the lines on top and the button; a tap there only sends it away. */
@Composable
internal fun BoxScope.PictureLayer(
    set: SetToDo,
    side: Dp,
    progress: () -> Float,
    takesCrown: Boolean,
) {
    if (!set.pictureUp && progress() <= 0f) return
    // While it goes, the set may have no picture any more.
    val name = remember(set.setId) { set.picture } ?: return
    val gone = LocalPictureGone.current
    // Without wheels or rest nothing else would hear the crown.
    val crown = remember { FocusRequester() }
    val hearsCrown = takesCrown && !set.resting
    if (hearsCrown && set.pictureUp) LaunchedEffect(crown) { crown.requestFocus() }
    val tap =
        if (set.pictureUp) {
            Modifier.clickable(interactionSource = null, indication = null) { gone(set.setId) }
        } else {
            Modifier
        }
    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            .padding(top = middleTop(set, side), bottom = BOTTOM_ROOM)
            .then(if (hearsCrown) Modifier.focusRequester(crown).focusable() else Modifier)
            .then(tap),
        contentAlignment = Alignment.Center,
    ) {
        val size = min(min(maxWidth, maxHeight) - PICTURE_AIR * 2, PICTURE_MOST)
        rememberExerciseIcon(name, size)?.let {
            ExerciseIcon(
                it,
                size,
                Modifier.graphicsLayer {
                    val part = progress()
                    val least = if (set.pictureUp) COMES_FROM else GOES_TO
                    alpha = part
                    scaleX = least + (1 - least) * part
                    scaleY = scaleX
                },
            )
        }
    }
}
