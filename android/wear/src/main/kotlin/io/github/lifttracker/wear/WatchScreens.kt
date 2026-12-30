// SPDX-License-Identifier: AGPL-3.0-or-later
@file:Suppress("MatchingDeclarationName") // The screens; WatchScreen only names them.

package io.github.lifttracker.wear

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import kotlinx.serialization.json.put

/** Which of the screens of the workout app is up. */
enum class WatchScreen {
    AMBIENT_WORKOUT,
    AMBIENT_IDLE,

    /** "Finish the workout?". */
    QUESTION,

    /** The set to do, all sets done, or the missing permission. */
    WORKOUT,
    SAVED,
    LIST,
    ROUTINE,
    NO_ROUTINES,

    /** Nothing yet: the service has not read what is stored, or the phone is waited for. */
    BLANK,
}

/** [routine] is where the person is among the routines, null without any. */
fun watchScreen(
    ambient: Boolean,
    state: WorkoutScreenState,
    asked: Boolean,
    routine: RoutineNav?,
    loaded: Boolean,
): WatchScreen {
    val workout = state.hasWorkout || state.permissionMissing
    return when {
        ambient -> if (workout) WatchScreen.AMBIENT_WORKOUT else WatchScreen.AMBIENT_IDLE
        asked && state.hasWorkout && state.canFinish -> WatchScreen.QUESTION
        workout -> WatchScreen.WORKOUT
        state.ended == EndedScreen.WAITING -> WatchScreen.BLANK
        state.ended == EndedScreen.SAVED -> WatchScreen.SAVED
        routine != null -> if (routine.showsList) WatchScreen.LIST else WatchScreen.ROUTINE
        loaded -> WatchScreen.NO_ROUTINES
        else -> WatchScreen.BLANK
    }
}

/** What can be tapped on the screens around a workout. */
internal data class ScreenActions(
    val onMore: () -> Unit,
    val onStart: (String) -> Unit,
    val onPick: (String) -> Unit,
    val onOthers: () -> Unit,
    val onFinish: () -> Unit,
    val onGoOn: () -> Unit,
    val onClose: () -> Unit,
)

@Composable
internal fun WatchScreenContent(
    shown: WatchScreen,
    status: WorkoutState,
    screen: WorkoutScreenState,
    routine: RoutineScreenState?,
    question: FinishQuestion?,
    actions: ScreenActions,
) {
    when (shown) {
        WatchScreen.AMBIENT_WORKOUT -> AmbientWorkoutScreen(screen)
        WatchScreen.AMBIENT_IDLE -> AmbientIdle(screen, routine)
        WatchScreen.QUESTION ->
            question?.let { FinishQuestionContent(it, screen, actions.onFinish, actions.onGoOn) }
        WatchScreen.WORKOUT -> Workout(status, screen, actions.onMore, actions.onFinish)
        WatchScreen.SAVED -> SavedContent(screen, actions.onClose)
        WatchScreen.LIST -> routine?.let { RoutineListContent(screen, it, actions.onPick, actions.onMore) }
        WatchScreen.ROUTINE ->
            routine?.let { RoutineHomeContent(screen, it, actions.onStart, actions.onOthers, actions.onMore) }
        WatchScreen.NO_ROUTINES -> NoRoutinesContent(screen, actions.onMore)
        WatchScreen.BLANK -> Blank()
    }
}

@Composable
internal fun Blank() = Box(Modifier.fillMaxSize().background(Color.Black))

/** How to finish, once per workout until the person has opened the question. */
@Composable
internal fun FinishHint(
    workout: String?,
    wanted: Boolean,
) {
    val context = LocalContext.current
    LaunchedEffect(workout, wanted) {
        if (!wanted || WorkoutStatus.state.value.hintWorkout == workout) return@LaunchedEffect
        if (WorkoutStore(context).finishLearned) return@LaunchedEffect
        WorkoutStatus.update { it.copy(hintWorkout = workout, hintAtElapsedMs = SystemClock.elapsedRealtime()) }
    }
}

@Composable
private fun AmbientIdle(
    screen: WorkoutScreenState,
    routine: RoutineScreenState?,
) {
    when {
        screen.ended == EndedScreen.SAVED -> AmbientIdleContent(screen, stringResource(R.string.saved_title), null)
        routine != null -> AmbientIdleContent(screen, routine.face.name, routine.face.line)
        else -> AmbientIdleContent(screen, stringResource(R.string.routines_none), null)
    }
}

/** The workout screen with its taps. */
@Composable
private fun Workout(
    status: WorkoutState,
    screen: WorkoutScreenState,
    onMore: () -> Unit,
    onFinish: () -> Unit,
) {
    val context = LocalContext.current
    WorkoutScreen(
        state = screen,
        onConfirm = { load, reps ->
            screen.set?.let { WorkoutService.confirm(context, it.workoutId, it.setId, load, reps) }
        },
        onUndo = {
            status.confirmation?.let { WorkoutService.undo(context, it.workoutId, it.setId) }
        },
        onStart = {
            screen.set?.let { WorkoutService.startSet(context, it.workoutId, it.setId) }
        },
        onCancel = {
            screen.set?.let { WorkoutService.undo(context, it.workoutId, it.setId) }
        },
        onRepsTurned = { turned ->
            logTurn(turned.reps, null)
            WorkoutStatus.update { it.copy(turned = turned) }
        },
        onLoadTurned = { turned ->
            logTurn(null, turned.load)
            WorkoutStatus.update { it.copy(turnedLoad = turned) }
        },
        onMore = onMore,
        onFinish = onFinish,
    )
}

/** Only the value that was turned is set. */
private fun logTurn(
    reps: Int?,
    load: Double?,
) {
    WearTestMode.log?.event("turn") {
        put("reps", reps)
        put("load", load)
    }
}
