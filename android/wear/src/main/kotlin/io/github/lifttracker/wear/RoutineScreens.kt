// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.CompactButton
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.EdgeButtonSize
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.SurfaceTransformation
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight
import io.github.lifttracker.core.watch.RoutineChoice
import io.github.lifttracker.core.watch.WatchRoutines

private const val NAME_TOP = 0.15f
private const val NAME_WIDTH = 0.72f
private const val MESSAGE_WIDTH = 0.76f
private const val LIST_TOP = 0.11f
private val EDGE_ROOM = 66.dp
private val TOUCH = 48.dp

/** Where the person is among the routines: nothing here starts anything. */
data class RoutineNav(
    val listOpen: Boolean = false,
    /** Id of the prepared workout tapped in the list. */
    val picked: String? = null,
) {
    fun openList() = RoutineNav(listOpen = true)

    fun pick(id: String) = copy(picked = id)

    /** One step back, or null on the first screen: there the swipe closes it. */
    fun back(): RoutineNav? =
        when {
            picked != null -> copy(picked = null)
            listOpen -> RoutineNav()
            else -> null
        }

    /** Back to the list when the routine picked is not in [routines] any more. */
    fun within(routines: WatchRoutines?): RoutineNav =
        if (picked != null && routines?.find(picked) == null) copy(picked = null) else this

    val showsList: Boolean get() = listOpen && picked == null
}

/** A routine as the first screen shows it. */
data class RoutineFace(
    val id: String,
    val name: String,
    val about: String,
    val line: String?,
)

data class RoutineScreenState(
    /** The one proposed, or the one picked from the list. */
    val face: RoutineFace,
    /** The list: every routine but the proposed one. */
    val others: List<RoutineFace>,
)

private fun RoutineChoice.face() = RoutineFace(routine.workout.id, routine.workout.name, routine.about, line)

/** Null without routines. */
fun routineScreenState(
    routines: WatchRoutines?,
    begun: Set<String>,
    date: String,
    nav: RoutineNav,
): RoutineScreenState? {
    val faces = routines?.forDay(date, begun)?.map { it.face() }.orEmpty()
    val proposed = faces.firstOrNull() ?: return null
    return RoutineScreenState(faces.find { it.id == nav.picked } ?: proposed, faces.drop(1))
}

/** The routine to start: "Start" at the bottom, the others behind the button in the middle. */
@Composable
fun RoutineHomeContent(
    state: WorkoutScreenState,
    routine: RoutineScreenState,
    onStart: (String) -> Unit,
    onOthers: () -> Unit,
    onMore: () -> Unit,
) {
    val face = routine.face
    // A second tap does not start a second time.
    var started by remember(face.id) { mutableStateOf(false) }
    // Another routine came under the finger, from the list or from the phone: a tap at once does nothing.
    val shownAt = remember(face.name) { SystemClock.elapsedRealtime() }
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black)) {
        val side = maxWidth
        LimitedTextSize {
            Column(
                modifier = Modifier.align(Alignment.TopCenter).padding(top = side * NAME_TOP).width(side * NAME_WIDTH),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                face.line?.let { Muted(it, 1) }
                Text(
                    face.name,
                    style = MaterialTheme.typography.titleMedium,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Muted(face.about, 1)
            }
        }
        val single = routine.others.isEmpty()
        Button(
            onClick = if (single) onMore else onOthers,
            colors = ButtonDefaults.filledTonalButtonColors(),
            // Apart from "Start": a finger on one must not hit the other.
            modifier =
                Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = EDGE_ROOM)
                    .defaultMinSize(minHeight = TOUCH),
        ) {
            Text(stringResource(if (single) R.string.workout_more else R.string.routines_other), maxLines = 1)
        }
        EdgeButton(
            onClick = {
                if (!started && finishTakesTap(SystemClock.elapsedRealtime() - shownAt)) {
                    started = true
                    onStart(face.id)
                }
            },
            buttonSize = EdgeButtonSize.Small,
            modifier = Modifier.align(Alignment.BottomCenter),
        ) {
            Text(stringResource(R.string.routines_start), maxLines = 1)
        }
        TopLine(state, side)
    }
}

/** "Choose a routine": the others, and "More" last. Scrolls with the crown and the finger. */
@Composable
fun RoutineListContent(
    state: WorkoutScreenState,
    routine: RoutineScreenState,
    onPick: (String) -> Unit,
    onMore: () -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black)) {
        val side: Dp = maxWidth
        // Rows shrink towards the edge of a round screen.
        val spec = rememberTransformationSpec()
        TransformingLazyColumn(
            state = rememberTransformingLazyColumnState(),
            // Under the time of day, which stays.
            modifier = Modifier.fillMaxSize().padding(top = side * LIST_TOP),
            contentPadding = PaddingValues(start = 10.dp, end = 10.dp, top = 8.dp, bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            item {
                Text(
                    stringResource(R.string.routines_choose),
                    style = MaterialTheme.typography.titleSmall,
                    textAlign = TextAlign.Center,
                )
            }
            items(routine.others, key = { it.id }) { other ->
                Button(
                    onClick = { onPick(other.id) },
                    colors = ButtonDefaults.filledTonalButtonColors(),
                    modifier = Modifier.fillMaxWidth().transformedHeight(this, spec).defaultMinSize(minHeight = TOUCH),
                    transformation = SurfaceTransformation(spec),
                    secondaryLabel = other.line?.let { line -> { Text(line, maxLines = 1) } },
                ) {
                    Text(other.name, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            item {
                Button(
                    onClick = onMore,
                    colors = ButtonDefaults.filledTonalButtonColors(),
                    modifier = Modifier.fillMaxWidth().transformedHeight(this, spec).defaultMinSize(minHeight = TOUCH),
                    transformation = SurfaceTransformation(spec),
                ) {
                    Text(stringResource(R.string.workout_more), maxLines = 1)
                }
            }
        }
        TopLine(state, side)
    }
}

/** Before the first routines arrive. */
@Composable
fun NoRoutinesContent(
    state: WorkoutScreenState,
    onMore: () -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black)) {
        val side = maxWidth
        Column(
            modifier = Modifier.align(Alignment.Center).width(side * MESSAGE_WIDTH),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                stringResource(R.string.routines_none),
                style = MaterialTheme.typography.titleSmall,
                textAlign = TextAlign.Center,
            )
            Muted(state.error ?: stringResource(R.string.routines_none_text), Int.MAX_VALUE)
            // Drawn small; the component keeps a touch target of 48dp.
            CompactButton(onClick = onMore, colors = ButtonDefaults.filledTonalButtonColors()) {
                Text(stringResource(R.string.workout_more), maxLines = 1)
            }
        }
        TopLine(state, side)
    }
}

/** Wrist down without a workout: a title and a line. */
@Composable
fun AmbientIdleContent(
    state: WorkoutScreenState,
    title: String,
    line: String?,
) {
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
        TopLine(state.copy(heartMissing = false), maxWidth)
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.padding(24.dp),
        ) {
            Text(title, color = Color.White, textAlign = TextAlign.Center, maxLines = 3)
            line?.let { Muted(it, 1) }
        }
    }
}

@Composable
private fun Muted(
    text: String,
    lines: Int,
) {
    Text(
        text,
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
        maxLines = lines,
        overflow = TextOverflow.Ellipsis,
    )
}
