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
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.wear.ambient.AmbientLifecycleObserver
import io.github.lifttracker.core.watch.WatchWorkout
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.serialization.json.put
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
                Content(ambient, ambientUpdates)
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
        // Only for the launch that asked for it.
        showOverLock(false)
        super.onStop()
    }

    /**
     * Finished or discarded on the phone: nothing is left to do here. Also while the screen is not in front, so that
     * opening the app later does not close it. Opened without a workout, it stays.
     */
    private suspend fun closeAfterWorkout() {
        WorkoutStatus.state.map { it.view != null }.first { it }
        WorkoutStatus.state.map { it.view != null }.first { !it }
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
        val ready = nearbyDevicesAllowed(this)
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
) {
    val context = LocalContext.current
    val status by WorkoutStatus.state.collectAsStateWithLifecycle()
    val latest by rememberUpdatedState(status)
    val view = LocalView.current
    // In ambient mode a new heart rate alone is not drawn: the screen changes once a minute, and once a second
    // while a rest or a timed set runs.
    val drawn = if (ambient) status.copy(heart = null) else status
    val screen by produceState(current(context, status), drawn, ambient, ambientUpdates) {
        value = current(context, status)
        if (ambient) {
            countInAmbient(context, status.view?.restEndMs, WatchWorkout.running(status.view)?.startedMs) {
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
    if (ambient) {
        AmbientWorkoutScreen(screen)
    } else {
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
            onMore = { context.startActivity(Intent(context, MoreActivity::class.java)) },
        )
    }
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

private fun current(
    context: Context,
    status: WorkoutState,
): WorkoutScreenState {
    val now = System.currentTimeMillis()
    val time = timeOfDay(now, ZoneId.systemDefault(), DateFormat.is24HourFormat(context))
    return workoutScreenState(status, now, SystemClock.elapsedRealtime(), time)
}
