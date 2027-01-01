// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.PowerManager
import android.os.SystemClock
import android.text.format.DateFormat
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.wear.ambient.AmbientLifecycleObserver
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import io.github.lifttracker.core.watch.WatchView
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.serialization.json.put
import java.time.LocalDate
import java.time.ZoneId

private const val TICK_MS = 200L
private const val AWAKE_AFTER_REST_MS = 2_000L
private const val ASKED = "asked_permissions"

/** Its own key: who answered before the heart rate was measured is asked for it once too. */
private const val ASKED_HEART = "asked_heart_rate"

/** The workout on the wrist: the main entry of the watch app. */
class WorkoutActivity : ComponentActivity() {
    private var ambient by mutableStateOf(false)

    /** Changes once a minute in ambient mode, to draw again. */
    private var ambientUpdates by mutableLongStateOf(0L)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null && askedByPhone(intent) && !WorkoutStore(this).openWithWorkout) {
            finishAndRemoveTask()
            return
        }
        if (savedInstanceState == null) turnScreenOnIfAsked(intent)
        lifecycle.addObserver(AmbientLifecycleObserver(this, ambientCallback))
        lifecycleScope.launch { closeAfterWorkout() }
        setContent {
            LiftTrackerWearTheme {
                AskPermissionsOnce(::startService)
                Content(ambient, ambientUpdates, onClose = ::close, onDismiss = ::finish)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Already in front, so it does not start again.
        WorkoutOpening.cancel(this)
        turnScreenOnIfAsked(intent)
    }

    override fun onStart() {
        super.onStart()
        WorkoutStatus.screenOpen = true
        WorkoutOpening.cancel(this)
        startService()
    }

    override fun onStop() {
        WorkoutStatus.screenOpen = false
        // What was said about a workout finished here is not said again at the next opening.
        WorkoutStatus.update { it.copy(ended = null) }
        // Only for the launch that asked for it.
        showOverLock(false)
        super.onStop()
    }

    /**
     * Finished or discarded on the phone: nothing is left to do here. Also while the screen is not in front, so that
     * opening the app later does not close it. Opened without a workout, it stays. Finished here it closes when the
     * phone has it ([closesScreen]).
     */
    private suspend fun closeAfterWorkout() {
        var before: String? = null
        WorkoutStatus.state.first { state ->
            val now = state.view?.workout?.id
            val closes = closesScreen(before, now, state.ended)
            before = now
            closes
        }
        close()
    }

    private fun close() {
        // Before onStop comes: another workout may start at once, and has to open the screen again.
        WorkoutStatus.screenOpen = false
        // With its task: "More" may lie on top.
        finishAndRemoveTask()
    }

    /** Started by the phone for a new workout, not again from the recent apps. */
    private fun askedByPhone(intent: Intent): Boolean =
        intent.action == Intent.ACTION_VIEW && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0

    /** Only when the watch or the phone opened the screen by itself, not at every launch. */
    private fun turnScreenOnIfAsked(intent: Intent) {
        val byPhone = askedByPhone(intent) && WorkoutStore(this).openWithWorkout
        if (!byPhone && !intent.getBooleanExtra(EXTRA_TURN_SCREEN_ON, false)) return
        if (byPhone) WearTestMode.log?.event("opening") { put("how", "phone") }
        intent.removeExtra(EXTRA_TURN_SCREEN_ON)
        // Off first: still on from an earlier opening, it would not turn the display on again.
        showOverLock(false)
        showOverLock(true)
    }

    private fun showOverLock(on: Boolean) {
        setShowWhenLocked(on)
        setTurnScreenOn(on)
    }

    private val ambientCallback =
        object : AmbientLifecycleObserver.AmbientLifecycleCallback {
            override fun onEnterAmbient(ambientDetails: AmbientLifecycleObserver.AmbientDetails) {
                ambient = true
            }

            override fun onUpdateAmbient() {
                ambientUpdates++
            }

            override fun onExitAmbient() {
                ambient = false
            }
        }

    private fun startService() {
        // With routines on the watch a workout can be kept without the phone: the `health` type of the service is
        // enough, and needs no Bluetooth permission.
        val ready =
            nearbyDevicesAllowed(this) ||
                WorkoutStore(this).hasRoutines &&
                checkSelfPermission(heartRatePermission) == PackageManager.PERMISSION_GRANTED
        WorkoutStatus.update { it.copy(permissionMissing = !ready) }
        if (ready) WorkoutService.start(this)
    }
}

@Composable
private fun AskPermissionsOnce(onAnswer: () -> Unit) {
    val context = LocalContext.current
    val launcher =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { onAnswer() }
    LaunchedEffect(Unit) {
        val prefs = context.getSharedPreferences("workout_activity", Context.MODE_PRIVATE)
        val wanted =
            buildList {
                if (!prefs.getBoolean(ASKED, false)) {
                    add(Manifest.permission.BLUETOOTH_ADVERTISE)
                    add(Manifest.permission.BLUETOOTH_CONNECT)
                    add(Manifest.permission.POST_NOTIFICATIONS)
                }
                if (!prefs.getBoolean(ASKED_HEART, false)) add(heartRatePermission)
            }
        prefs
            .edit()
            .putBoolean(ASKED, true)
            .putBoolean(ASKED_HEART, true)
            .apply()
        val missing = wanted.filter { context.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (missing.isNotEmpty()) launcher.launch(missing.toTypedArray())
    }
}

@Composable
private fun Content(
    ambient: Boolean,
    ambientUpdates: Long,
    onClose: () -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val status by WorkoutStatus.state.collectAsStateWithLifecycle()
    val screen = drawnState(status, ambient, ambientUpdates)

    var nav by remember { mutableStateOf(RoutineNav()) }
    // A new list has new ids: what was picked from the old one is picked again, never replaced by another routine.
    nav = nav.within(status.routines)
    val routine = routineScreenState(status.routines, status.begun, LocalDate.now().toString(), nav)
    var question by rememberFinishQuestion(status.view?.workout?.id, ambient)
    val list = rememberWorkoutList(status, screen, ambient)
    val canFinish = screen.canFinish
    // Another workout or its end: back to the first screen.
    LaunchedEffect(screen.hasWorkout) { nav = RoutineNav() }
    WorkoutHint(status.view?.workout?.id, canFinish, screen.set != null && !ambient)
    val inLists = !screen.hasWorkout && screen.ended == EndedScreen.NONE && routine != null && nav.back() != null

    val goBack = {
        if (list.value != null) {
            list.value = null
        } else if (canFinish) {
            question = if (question == null) FinishQuestion(SystemClock.elapsedRealtime()) else null
            WorkoutStore(context).finishLearned = true
        } else {
            nav = nav.back() ?: nav
        }
    }
    val intercepts = list.value != null || canFinish || inLists
    // The swipe to the right: the system's own dismiss is off (themes.xml), so that it can be read here.
    BackHandler(enabled = intercepts, onBack = goBack)
    val shown =
        watchScreen(
            ambient,
            screen,
            question != null,
            routine?.let { nav },
            status.loaded,
            listOpen = list.value != null,
        )
    // Above the screens, so that leaving the workout one never replays a picture.
    val pictures = remember { PictureMemory() }
    val drawn = withPicture(screen, pictures, hidden = shown != WatchScreen.WORKOUT)
    // The box may keep the first function it was given.
    val dismissed by rememberUpdatedState { if (intercepts) goBack() else onDismiss() }
    BasicSwipeToDismissBox(onDismissed = { dismissed() }) { isBackground ->
        if (isBackground) {
            Blank()
            return@BasicSwipeToDismissBox
        }
        val finishWorkout = {
            endWorkout(context, status.view)
            question = null
        }
        val asked = question
        FadesInOnWaking(ambient, screen.set?.takeUnless { it.cardio?.running == true }?.rest) {
            WatchScreenContent(
                shown = shown,
                status = status,
                screen = drawn,
                routine = routine,
                question = asked,
                actions =
                    ScreenActions(
                        onMore = { context.startActivity(Intent(context, MoreActivity::class.java)) },
                        onStart = { WorkoutService.beginWorkout(context, it) },
                        onPick = { nav = nav.pick(it) },
                        onOthers = { nav = nav.openList() },
                        onFinish = finishWorkout,
                        onGoOn = { question = null },
                        onClose = onClose,
                        onList = { list.value = openWorkoutList(context, status.view) },
                        onPictureGone = pictures::gone,
                    ),
            )
        }
    }
}

private fun endWorkout(
    context: Context,
    view: WatchView?,
) {
    if (view != null) WorkoutService.endWorkout(context, view.workout.id)
}

/**
 * The list of the workout while it is open. It closes by itself as `ListOpening.at` says, and when the app is
 * left; the button under the finger then waits a moment.
 */
@Composable
private fun rememberWorkoutList(
    status: WorkoutState,
    screen: WorkoutScreenState,
    ambient: Boolean,
): MutableState<ListOpening?> {
    val list = remember { mutableStateOf<ListOpening?>(null) }
    val close = {
        list.value = null
        WorkoutStatus.update { it.copy(listClosedAtElapsedMs = SystemClock.elapsedRealtime()) }
    }
    LaunchedEffect(status.view, screen.set?.rest?.leftS, ambient) {
        val open = list.value ?: return@LaunchedEffect
        val now = open.at(status.view, ambient, System.currentTimeMillis())
        if (now == null) close() else list.value = now
    }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { if (list.value != null) close() }
    return list
}

/** Null without a workout. Once opened, the hint on it is not needed. */
private fun openWorkoutList(
    context: Context,
    view: WatchView?,
): ListOpening? {
    if (view == null) return null
    WorkoutStore(context).listLearned = true
    WorkoutStatus.update { if (it.hintOfList) it.copy(hintAtElapsedMs = null) else it }
    return ListOpening.of(view, System.currentTimeMillis())
}

/** The open question on finishing: over with another workout, and when the wrist goes down. */
@Composable
private fun rememberFinishQuestion(
    workout: String?,
    ambient: Boolean,
): MutableState<FinishQuestion?> {
    val question = remember(workout) { mutableStateOf<FinishQuestion?>(null) }
    LaunchedEffect(ambient) { if (ambient) question.value = null }
    return question
}

/** What the workout screen draws, kept up with the clock. */
@Composable
private fun drawnState(
    status: WorkoutState,
    ambient: Boolean,
    ambientUpdates: Long,
): WorkoutScreenState {
    val context = LocalContext.current
    val latest by rememberUpdatedState(status)
    val view = LocalView.current
    // In ambient mode a new heart rate alone is not drawn: the screen changes once a minute, and once a second
    // while a rest or a timed set runs.
    val drawn = if (ambient) status.copy(heart = null) else status
    val screen by produceState(current(context, status), drawn, ambient, ambientUpdates) {
        value = current(context, status)
        if (ambient) {
            val (restEndMs, startedMs) = ambientCounting(status.view)
            countInAmbient(context, restEndMs, startedMs) {
                value = current(context, latest)
                // Lets a dozing display draw at once.
                view.invalidate()
            }
        }
        while (!ambient) {
            delay(TICK_MS)
            value = current(context, status)
        }
    }
    SideEffect { view.keepScreenOn = screen.set?.timer?.keepScreenOn == true }
    return screen
}

/**
 * Draws at every second of a rest or of a timed set. The watch is kept awake only until the rest ends, or for
 * the first [TIMER_AWAKE_MS] of the time.
 */
private suspend fun countInAmbient(
    context: Context,
    restEndMs: Long?,
    startedMs: Long?,
    draw: () -> Unit,
) {
    val endMs = startedMs?.let { it + TIMER_AWAKE_MS } ?: restEndMs ?: return
    val leftMs = endMs - System.currentTimeMillis()
    if (leftMs <= 0) return
    val wakeLock =
        context
            .getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lifttracker:ambient-rest")
    wakeLock.acquire(leftMs + AWAKE_AFTER_REST_MS)
    try {
        while (true) {
            val now = System.currentTimeMillis()
            val next = if (startedMs != null) nextTimerChangeMs(startedMs, now) else nextRestChangeMs(restEndMs, now)
            delay(next ?: break)
            draw()
        }
    } finally {
        if (wakeLock.isHeld) wakeLock.release()
    }
}

private fun current(
    context: Context,
    status: WorkoutState,
): WorkoutScreenState {
    val now = System.currentTimeMillis()
    val time = timeOfDay(now, ZoneId.systemDefault(), DateFormat.is24HourFormat(context))
    return workoutScreenState(status, now, SystemClock.elapsedRealtime(), time)
}
