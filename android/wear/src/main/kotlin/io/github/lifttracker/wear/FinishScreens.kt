// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.EdgeButtonSize
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import io.github.lifttracker.core.watch.EventQueue
import kotlinx.coroutines.delay

/** How long the question on finishing waits for an answer. */
const val FINISH_QUESTION_MS = 6_000L

private const val QUESTION_TOP = 0.15f
private const val SAVED_TOP = 0.14f
private const val TITLE_WIDTH = 0.68f
private const val BUTTON_WIDTH = 0.6f
private val BUTTON_HEIGHT = 48.dp

/** An open question, asked at [askedAtElapsedMs]. */
data class FinishQuestion(
    val askedAtElapsedMs: Long,
)

/** The button that finishes sits close to where a finger just was: a tap at once does nothing. */
fun finishTakesTap(sinceShownMs: Long): Boolean = sinceShownMs >= TAP_GUARD_MS

/** The workout finished from this watch. */
data class EndedHere(
    val workoutId: String,
    /** Number of its `end` in the queue. */
    val seq: Long,
    /** Without a set done: thrown away. */
    val deleted: Boolean,
    /** Until when (`elapsedRealtime`) the phone is waited for before saying it is kept on the watch. */
    val waitUntilElapsedMs: Long,
    /** The phone has the `end`. */
    val acked: Boolean = false,
) {
    /** After [queue] dropped what the phone acknowledged. */
    fun acknowledged(queue: EventQueue): EndedHere = copy(acked = acked || queue.events.none { it.seq == seq })
}

enum class EndedScreen {
    NONE,

    /** A moment for the phone to answer. */
    WAITING,

    /** "Workout saved on the watch". */
    SAVED,
}

fun endedScreen(
    ended: EndedHere?,
    hasWorkout: Boolean,
    nowElapsedMs: Long,
): EndedScreen =
    when {
        ended == null || hasWorkout || ended.deleted || ended.acked -> EndedScreen.NONE
        nowElapsedMs < ended.waitUntilElapsedMs -> EndedScreen.WAITING
        else -> EndedScreen.SAVED
    }

/**
 * Whether the screen closes as the workout [before] gives way to [now] (ids, null without one). Ended on the
 * phone it closes; ended here it stays until the phone has it, and a thrown away one leaves it open.
 */
fun closesScreen(
    before: String?,
    now: String?,
    ended: EndedHere?,
): Boolean =
    when {
        now != null -> false
        ended != null && ended.acked && !ended.deleted -> true
        else -> before != null && before != ended?.workoutId
    }

/** "Finish the workout?", or without a set done "Delete the workout?". "Go on" is where the check mark was. */
@Composable
fun FinishQuestionContent(
    question: FinishQuestion,
    state: WorkoutScreenState,
    onFinish: () -> Unit,
    onGoOn: () -> Unit,
) {
    val goOn by rememberUpdatedState(onGoOn)
    LaunchedEffect(question) {
        delay(FINISH_QUESTION_MS)
        goOn()
    }
    // With the screen off the delay above may not run on.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { goOn() }

    val delete = state.doneSets == 0
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black)) {
        val side = maxWidth
        LimitedTextSize {
            Column(
                modifier = Modifier.align(Alignment.TopCenter).padding(top = side * QUESTION_TOP),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Title(stringResource(if (delete) R.string.delete_question else R.string.finish_question), side)
                Muted(
                    if (delete) {
                        stringResource(R.string.delete_no_sets)
                    } else {
                        pluralStringResource(
                            R.plurals.finish_sets_done,
                            state.doneSets,
                            state.doneSets,
                            state.totalSets,
                        )
                    },
                    side,
                )
                Button(
                    onClick = {
                        if (finishTakesTap(SystemClock.elapsedRealtime() - question.askedAtElapsedMs)) onFinish()
                    },
                    colors =
                        ButtonDefaults.filledTonalButtonColors(
                            contentColor =
                                if (delete) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                        ),
                    modifier = Modifier.width(side * BUTTON_WIDTH).defaultMinSize(minHeight = BUTTON_HEIGHT),
                ) {
                    Text(
                        stringResource(if (delete) R.string.delete_confirm else R.string.finish_and_save),
                        modifier = Modifier.width(side * BUTTON_WIDTH),
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                    )
                }
            }
        }
        EdgeButton(
            onClick = onGoOn,
            buttonSize = EdgeButtonSize.Small,
            modifier = Modifier.align(Alignment.BottomCenter),
        ) {
            Text(stringResource(R.string.workout_go_on), maxLines = 1)
        }
        TopLine(state, side)
    }
}

/** Every set done, on a workout the watch can finish. The undo of the last set comes first. */
@Composable
fun BoxScope.CompleteContent(
    state: WorkoutScreenState,
    side: Dp,
    onUndo: () -> Unit,
    onFinish: () -> Unit,
) {
    Column(
        modifier = Modifier.align(Alignment.Center).offersList(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Title(stringResource(R.string.complete_all), side)
        val minutes = state.trainedMin?.toInt()
        Muted(
            if (minutes == null) {
                pluralStringResource(R.plurals.complete_sets, state.totalSets, state.totalSets)
            } else {
                pluralStringResource(R.plurals.complete_sets_in_minutes, state.totalSets, state.totalSets, minutes)
            },
            side,
        )
    }
    if (state.undo != UndoButton.NONE) {
        ConfirmButton(state.undo, onConfirm = {}, onUndo = onUndo)
    } else {
        GuardedEdgeButton(R.string.complete_finish, onFinish)
    }
}

/** The finished workout is on the watch only: said until the phone has it. */
@Composable
fun SavedContent(
    state: WorkoutScreenState,
    onClose: () -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black)) {
        val side = maxWidth
        LimitedTextSize {
            Column(
                modifier = Modifier.align(Alignment.TopCenter).padding(top = side * SAVED_TOP),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Title(stringResource(R.string.saved_title), side)
                Muted(stringResource(R.string.saved_text), side)
            }
        }
        GuardedEdgeButton(R.string.saved_close, onClose)
        TopLine(state, side)
    }
}

/** At the bottom; ignores taps for a moment after it appears. */
@Composable
private fun BoxScope.GuardedEdgeButton(
    label: Int,
    onClick: () -> Unit,
) {
    val shownAt by remember(label) { mutableLongStateOf(SystemClock.elapsedRealtime()) }
    EdgeButton(
        onClick = { if (finishTakesTap(SystemClock.elapsedRealtime() - shownAt)) onClick() },
        buttonSize = EdgeButtonSize.Small,
        modifier = Modifier.align(Alignment.BottomCenter),
    ) {
        Text(stringResource(label), maxLines = 1)
    }
}

@Composable
private fun Title(
    text: String,
    side: Dp,
) {
    Text(
        text,
        modifier = Modifier.width(side * TITLE_WIDTH),
        style = MaterialTheme.typography.titleSmall,
        textAlign = TextAlign.Center,
        maxLines = 3,
    )
}

@Composable
private fun Muted(
    text: String,
    side: Dp,
) {
    Text(
        text,
        modifier = Modifier.width(side * TITLE_WIDTH),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
    )
}
