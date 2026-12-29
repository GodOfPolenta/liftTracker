// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.app.NotificationManager
import android.app.Service
import android.bluetooth.BluetoothAdapter
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.SystemClock
import io.github.lifttracker.core.watch.EventQueue
import io.github.lifttracker.core.watch.HeartSampler
import io.github.lifttracker.core.watch.Outgoing
import io.github.lifttracker.core.watch.SnapshotSet
import io.github.lifttracker.core.watch.WatchLifetime
import io.github.lifttracker.core.watch.WatchSnapshot
import io.github.lifttracker.core.watch.WatchView
import io.github.lifttracker.core.watch.WatchWorkout
import kotlinx.serialization.json.put

/**
 * Foreground service of the workout on the wrist (`docs/watch-protocol.md`): holds the last snapshot and the
 * queue of events, talks to the phone, measures the heart rate and the pushes, and signals the end of a rest
 * and the times of a timed set.
 * Between workouts it can stay on only waiting for the phone: nothing shown, measured or timed.
 *
 * All state lives on one handler thread. The permissions are checked before it starts.
 */
@Suppress("TooManyFunctions")
class WorkoutService :
    Service(),
    WorkoutGattServer.Listener {
    private lateinit var thread: HandlerThread
    private lateinit var handler: Handler
    private lateinit var store: WorkoutStore
    private lateinit var gatt: WorkoutGattServer
    private lateinit var buzzer: WorkoutBuzzer
    private lateinit var notification: WorkoutNotification
    private lateinit var heart: WorkoutHeartRate
    private lateinit var motion: WorkoutMotion
    private lateinit var opening: WorkoutOpening

    private var snapshot: WatchSnapshot? = null
    private var queue = EventQueue()
    private var view: WatchView? = null
    private var watch = ""
    private var lastSentAt = 0L
    private var lastHeartSentAt = 0L
    private var lastActive = 0L
    private var lastUsed = 0L

    /** Until the first start says otherwise. */
    private var waiting = true

    /** Whether the foreground service has the `health` type now. */
    @Volatile
    private var healthType = false

    @Volatile
    private var lastStartId = 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        notification = WorkoutNotification(this)
        notification.createChannel()
        store = WorkoutStore(this)
        opening = WorkoutOpening(this, store)
        thread = HandlerThread("lifttracker-workout").apply { start() }
        handler = Handler(thread.looper)
        registerReceiver(bluetoothState, IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED))
        registerReceiver(
            screenState,
            IntentFilter(Intent.ACTION_SCREEN_ON).apply { addAction(Intent.ACTION_SCREEN_OFF) },
        )
        handler.post { begin() }
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int,
    ): Int {
        lastStartId = startId
        // By the system after a kill, or after a restart of the watch or an update.
        val background = intent == null || intent.action == ACTION_WAIT
        val quiet = background && store.openWithWorkout && WorkoutStatus.state.value.view == null
        // With `health` the sensor can be read with the screen off. The system refuses it, for one, to a
        // service restarted in the background: the next start from the screen upgrades it.
        val health = (intent?.action != ACTION_WAIT || healthType) && enterHealthForeground(quiet)
        if (!health && !enterForeground(ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE, quiet)) {
            // The Bluetooth permission was taken away.
            stopSelf()
            return START_NOT_STICKY
        }
        handler.post {
            heart.allowed = health
            if (background) {
                startInBackground()
            } else {
                // Opening the app brings a stored workout back for another while.
                if (waiting) used()
                activate()
                onAction(intent)
            }
            updateHeart()
        }
        return START_STICKY
    }

    private fun enterHealthForeground(quiet: Boolean): Boolean =
        checkSelfPermission(heartRatePermission) == PackageManager.PERMISSION_GRANTED &&
            enterForeground(
                ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE or ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH,
                quiet,
            )

    private fun enterForeground(
        type: Int,
        quiet: Boolean,
    ): Boolean =
        try {
            val shown =
                if (quiet) notification.buildWaiting() else notification.build(WorkoutStatus.state.value.view)
            startForeground(WorkoutNotification.ID, shown, type)
            healthType = type and ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH != 0
            true
        } catch (_: SecurityException) {
            false
        } catch (_: IllegalStateException) {
            // ForegroundServiceStartNotAllowedException.
            false
        }

    override fun onDestroy() {
        unregisterReceiver(bluetoothState)
        unregisterReceiver(screenState)
        handler.post {
            handler.removeCallbacksAndMessages(null)
            buzzer.cancel()
            heart.close()
            motion.close()
            gatt.close()
            WorkoutStatus.update { it.copy(connected = false) }
        }
        thread.quitSafely()
        super.onDestroy()
    }

    private fun begin() {
        watch = store.watchId.toHexString()
        queue = store.loadQueue()
        snapshot = store.loadSnapshot()?.let(WatchSnapshot::parse)
        buzzer = WorkoutBuzzer(this, handler) { showNotification() }
        gatt = WorkoutGattServer(this, handler, store.watchId, this)
        heart =
            WorkoutHeartRate(
                this,
                handler,
                onReading = { reading -> WorkoutStatus.update { it.copy(heart = reading) } },
                onMeasuring = { since -> WorkoutStatus.update { it.copy(measuringSinceElapsedMs = since) } },
            )
        motion = WorkoutMotion(this, handler)
        gatt.lowPower = true
        gatt.open()
    }

    // region Waiting

    private fun startInBackground() {
        if (!waiting) {
            showNotification()
            return
        }
        val wait =
            WatchLifetime.startsWaiting(
                openWithWorkout = store.openWithWorkout,
                hasWorkout = snapshot?.workout != null,
                usedAtMs = store.usedAtMs,
                nowMs = System.currentTimeMillis(),
            )
        if (wait) enterWaiting() else activate()
    }

    /** Stops showing, measuring and timing the workout; snapshot, queue and samples stay stored. */
    private fun enterWaiting() {
        waiting = true
        listOf(lifetime, heartTicker, resend, resendHeart).forEach(handler::removeCallbacks)
        heart.allowed = false
        gatt.lowPower = true
        WorkoutOpening.cancel(this)
        refresh()
        // Gives up the `health` type, if it had it.
        enterForeground(ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE, quiet = true)
    }

    /** Leaves waiting: shows and measures the stored workout, and runs the timers. */
    private fun activate() {
        if (!waiting) return
        waiting = false
        lastActive = SystemClock.elapsedRealtime()
        lastUsed = lastActive
        gatt.lowPower = false
        // The system may refuse it in the background; then the next start from the screen gets it.
        if (!heart.allowed) heart.allowed = enterHealthForeground(quiet = false)
        refresh()
        handler.postDelayed(lifetime, LIFETIME_PERIOD_MS)
        handler.post(heartTicker)
    }

    private fun used() {
        lastUsed = SystemClock.elapsedRealtime()
        store.usedAtMs = System.currentTimeMillis()
    }

    // endregion

    private val bluetoothState =
        object : BroadcastReceiver() {
            override fun onReceive(
                context: Context,
                intent: Intent,
            ) {
                when (intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, BluetoothAdapter.ERROR)) {
                    BluetoothAdapter.STATE_ON -> handler.post { gatt.open() }
                    BluetoothAdapter.STATE_TURNING_OFF ->
                        handler.post {
                            gatt.close()
                            WorkoutStatus.update { it.copy(connected = false) }
                        }
                }
            }
        }

    /** Only for the test mode; the ambient screen counts as off. */
    private val screenState =
        object : BroadcastReceiver() {
            override fun onReceive(
                context: Context,
                intent: Intent,
            ) {
                val on = intent.action == Intent.ACTION_SCREEN_ON
                WearTestMode.log?.event("screen") { put("state", if (on) "on" else "off") }
            }
        }

    // region Taps

    private fun onAction(intent: Intent?) {
        val action = intent?.action ?: return
        val current = view ?: return
        val workout = intent.getStringExtra(EXTRA_WORKOUT)
        val set = intent.getStringExtra(EXTRA_SET)
        if (workout != current.workout.id || set == null) return
        // Guards against a tap that arrives twice, or after the phone changed the set.
        val target = current.workout.sets.find { it.id == set } ?: return
        used()
        act(action, intent, current, target)
    }

    private fun act(
        action: String,
        intent: Intent,
        current: WatchView,
        target: SnapshotSet,
    ) {
        val workout = current.workout.id
        val set = target.id
        val timed = current.workout.exercises[target.ex].timed
        val running = target.startedMs != null
        when {
            action == ACTION_START && !target.done && timed && !running -> start(current, set)
            // A timed set is only ticked by stopping its time.
            action == ACTION_CONFIRM && !target.done && (!timed || running) -> confirm(intent, workout, target)
            action == ACTION_UNDO && (target.done || running) -> undo(workout, set)
        }
    }

    private fun start(
        current: WatchView,
        set: String,
    ) {
        // Only the set to do can run.
        if (current.current?.let(current.workout.sets::get)?.id != set) return
        val workout = current.workout.id
        logTap("start", workout, set, null, null)
        WorkoutStatus.update { it.copy(confirmation = null) }
        commit(queue.start(workout, set, System.currentTimeMillis() + WatchWorkout.TIMER_LEAD_MS))
        buzzer.tick()
    }

    private fun confirm(
        intent: Intent,
        workout: String,
        target: SnapshotSet,
    ) {
        val set = target.id
        val now = System.currentTimeMillis()
        val durationS = target.startedMs?.let { WatchWorkout.heldSeconds(it, now) }
        // Stopped before a full second: no set.
        if (target.startedMs != null && durationS == null) {
            undo(workout, set)
            return
        }
        val load = if (intent.hasExtra(EXTRA_LOAD)) intent.getDoubleExtra(EXTRA_LOAD, 0.0) else null
        val reps = if (intent.hasExtra(EXTRA_REPS)) intent.getIntExtra(EXTRA_REPS, 0) else null
        // Read before the commit, which moves on to the next set.
        val pushes = motion.confirmed(set, reps)
        logTap("confirm", workout, set, load, reps, durationS)
        // Before the next set is shown, so that the button is already locked on it.
        WorkoutStatus.update {
            it.copy(
                confirmation = Confirmation(workout, set, lastUsed),
                turned = null,
                turnedLoad = null,
            )
        }
        commit(queue.done(workout, set, load, reps, now, pushes, durationS))
        buzzer.tick()
    }

    private fun undo(
        workout: String,
        set: String,
    ) {
        logTap("undo", workout, set, null, null)
        // Cancelling a time keeps what was turned: it is the same set still.
        val cancel =
            view
                ?.workout
                ?.sets
                ?.any { it.id == set && !it.done } == true
        commit(queue.undo(workout, set, System.currentTimeMillis()))
        if (!cancel) WorkoutStatus.update { it.copy(confirmation = null, turned = null, turnedLoad = null) }
    }

    private fun logTap(
        action: String,
        workout: String,
        set: String,
        load: Double?,
        reps: Int?,
        durationS: Int? = null,
    ) {
        WearTestMode.log?.event("tap") {
            put("action", action)
            put("workout", workout)
            put("set", set)
            put("load", load)
            put("reps", reps)
            durationS?.let { put("duration_s", it) }
        }
    }

    /** Stores the event before it is shown or sent. */
    private fun commit(next: EventQueue) {
        queue = next
        store.saveQueue(next)
        refresh()
        sendQueue()
    }

    // endregion

    // region Phone

    override fun onSnapshot(json: String) {
        WearTestMode.log?.event("snapshot") { put("json", json) }
        val parsed = WatchSnapshot.parse(json) ?: return
        store.saveSnapshot(json)
        snapshot = parsed
        val left = queue.acknowledge(parsed.acks[watch])
        if (left != queue) {
            queue = left
            store.saveQueue(left)
        }
        val heartLeft = heart.acknowledge(parsed.heartAcks[watch])
        val before = view?.workout?.id
        // Without a workout a waiting watch goes on waiting.
        if (parsed.workout != null) activate()
        refresh()
        // The screen takes the notification away, and its vibration with it.
        if (opening.onSnapshot(view?.workout)) buzzer.opened()
        // Still unacknowledged: send again, but not in a tight loop with the phone.
        handler.removeCallbacks(resend)
        handler.postDelayed(resend, gapLeft(lastSentAt))
        if (before != null && before != view?.workout?.id) {
            // The workout is over: its last samples go at once, and the service stays for their answer.
            lastActive = SystemClock.elapsedRealtime()
            handler.removeCallbacks(resendHeart)
            sendHeart()
        } else if (heartLeft) {
            handler.removeCallbacks(resendHeart)
            handler.postDelayed(resendHeart, gapLeft(lastHeartSentAt))
        }
    }

    private fun gapLeft(sentAt: Long) = (sentAt + RESEND_GAP_MS - SystemClock.elapsedRealtime()).coerceAtLeast(0)

    override fun onSubscriber(subscribed: Boolean) {
        used()
        if (subscribed) activate()
        logLink(if (subscribed) "subscribed" else "unsubscribed")
        WorkoutStatus.update { it.copy(connected = subscribed, error = null) }
        if (subscribed) {
            sendQueue()
            sendHeart()
        }
    }

    override fun onError(message: String) {
        logLink("error")
        WorkoutStatus.update { it.copy(error = message) }
    }

    private fun logLink(state: String) {
        WearTestMode.log?.event("link") { put("state", state) }
    }

    private fun send(
        kind: Outgoing,
        message: String,
    ) {
        WearTestMode.log?.event("message") { put("json", message) }
        gatt.send(kind, message)
    }

    private val resend = Runnable { sendQueue() }

    private fun sendQueue() {
        if (queue.events.isEmpty() || !gatt.subscribed) return
        lastSentAt = SystemClock.elapsedRealtime()
        send(Outgoing.EVENTS, queue.message(watch))
    }

    // endregion

    // region Heart rate

    private val resendHeart = Runnable { sendHeart() }

    private fun sendHeart() {
        if (!gatt.subscribed) return
        val message = heart.message(watch) ?: return
        lastHeartSentAt = SystemClock.elapsedRealtime()
        send(Outgoing.HEART, message)
    }

    private fun updateHeart() = heart.update(view?.workout?.id)

    /** Just after each window of the samples: stores it, sends the live value and, once a minute, the samples. */
    private val heartTicker: Runnable =
        object : Runnable {
            override fun run() {
                // Also sees a permission given or a limit reached meanwhile.
                updateHeart()
                heart.tick()
                if (gatt.subscribed) heart.liveMessage(watch)?.let { send(Outgoing.LIVE, it) }
                if (SystemClock.elapsedRealtime() - lastHeartSentAt >= HEART_PERIOD_MS) sendHeart()
                val intoWindow = System.currentTimeMillis().mod(HeartSampler.WINDOW_MS)
                handler.postDelayed(this, HeartSampler.WINDOW_MS - intoWindow + TICK_SLACK_MS)
            }
        }

    // endregion

    private fun refresh() {
        view = if (waiting) null else WatchWorkout.view(snapshot, queue, watch)
        if (view != null) lastActive = SystemClock.elapsedRealtime()
        WorkoutStatus.update { it.copy(view = view) }
        updateHeart()
        motion.update(view?.workout?.id, WatchWorkout.setToMeasure(view))
        buzzer.schedule(view?.restEndMs, view?.workout?.restBeep == true)
        val timed = WatchWorkout.running(view)
        buzzer.time(timed?.startedMs, timed?.goalS)
        showNotification()
    }

    private fun showNotification() {
        val shown = if (waiting) notification.buildWaiting() else notification.build(view)
        getSystemService(NotificationManager::class.java).notify(WorkoutNotification.ID, shown)
    }

    private val lifetime: Runnable =
        object : Runnable {
            override fun run() {
                val now = SystemClock.elapsedRealtime()
                if (view != null || WorkoutStatus.screenOpen) lastActive = now
                if (gatt.subscribed) used()
                val decision =
                    WatchLifetime.decide(
                        now = now,
                        activity =
                            WatchLifetime.Activity(
                                hasWorkout = view != null,
                                screenOpen = WorkoutStatus.screenOpen,
                                subscribed = gatt.subscribed,
                                lastActive = lastActive,
                                lastUsed = lastUsed,
                            ),
                        openWithWorkout = store.openWithWorkout,
                    )
                if (decision == WatchLifetime.Decision.WAIT) {
                    enterWaiting()
                    return
                }
                // Not if a tap has started the service again in the meantime.
                if (decision == WatchLifetime.Decision.STOP) stopSelf(lastStartId)
                handler.postDelayed(this, LIFETIME_PERIOD_MS)
            }
        }

    companion object {
        private const val ACTION_CONFIRM = "io.github.lifttracker.wear.CONFIRM"
        private const val ACTION_UNDO = "io.github.lifttracker.wear.UNDO"
        private const val ACTION_START = "io.github.lifttracker.wear.START"
        private const val ACTION_WAIT = "io.github.lifttracker.wear.WAIT"
        private const val EXTRA_WORKOUT = "workout"
        private const val EXTRA_SET = "set"
        private const val EXTRA_LOAD = "load"
        private const val EXTRA_REPS = "reps"
        private const val LIFETIME_PERIOD_MS = 30_000L
        private const val RESEND_GAP_MS = 2_000L
        private const val HEART_PERIOD_MS = 60_000L
        private const val TICK_SLACK_MS = 100L

        fun start(context: Context) {
            context.startForegroundService(Intent(context, WorkoutService::class.java))
        }

        /** A start in the background, to wait for the phone. */
        fun startWaiting(context: Context) {
            context.startForegroundService(Intent(context, WorkoutService::class.java).setAction(ACTION_WAIT))
        }

        fun confirm(
            context: Context,
            workout: String,
            set: String,
            load: Double?,
            reps: Int?,
        ) {
            val intent = intent(context, ACTION_CONFIRM, workout, set)
            if (load != null) intent.putExtra(EXTRA_LOAD, load)
            if (reps != null) intent.putExtra(EXTRA_REPS, reps)
            context.startForegroundService(intent)
        }

        /** Starts the time of a timed set. */
        fun startSet(
            context: Context,
            workout: String,
            set: String,
        ) {
            context.startForegroundService(intent(context, ACTION_START, workout, set))
        }

        fun undo(
            context: Context,
            workout: String,
            set: String,
        ) {
            context.startForegroundService(intent(context, ACTION_UNDO, workout, set))
        }

        private fun intent(
            context: Context,
            action: String,
            workout: String,
            set: String,
        ) = Intent(context, WorkoutService::class.java)
            .setAction(action)
            .putExtra(EXTRA_WORKOUT, workout)
            .putExtra(EXTRA_SET, set)
    }
}
