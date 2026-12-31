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
import io.github.lifttracker.core.watch.WatchCardio
import io.github.lifttracker.core.watch.WatchLifetime
import io.github.lifttracker.core.watch.WatchRoutines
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
    private lateinit var own: WorkoutOwn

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

    /** Both threads post the notification: a stale view must not bring a finished workout back. */
    private val notificationLock = Any()

    /** The id the foreground notification is under, guarded by [notificationLock]. */
    private var shownId = 0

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
        // With `health` the sensor can be read with the screen off. The system refuses it, for one, to a
        // service restarted in the background: the next start from the screen upgrades it.
        val health = (intent?.action != ACTION_WAIT || healthType) && enterHealthForeground()
        if (!health && !enterForeground(ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)) {
            // The Bluetooth permission was taken away, and `health` alone is not allowed either.
            stopSelf()
            return START_NOT_STICKY
        }
        handler.post {
            heart.allowed = health
            // Nothing when already open; opens it when the Bluetooth permission was given meanwhile.
            gatt.open()
            if (background) {
                startInBackground()
            } else {
                // Opening the app brings a stored workout back for another while.
                if (waiting) used()
                activate()
                onAction(intent)
            }
            updateHeart()
            // The view may have changed since the notification of this start.
            showNotification()
        }
        return START_STICKY
    }

    private fun enterHealthForeground(): Boolean {
        if (checkSelfPermission(heartRatePermission) != PackageManager.PERMISSION_GRANTED) return false
        // Without the Bluetooth permission the system refuses `connectedDevice`: a workout can still be kept.
        val nearby = if (nearbyDevicesAllowed(this)) ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE else 0
        return enterForeground(nearby or ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
    }

    /** With another id than before, the system removes the previous notification. */
    private fun enterForeground(type: Int): Boolean =
        synchronized(notificationLock) {
            val current = WorkoutStatus.state.value.view
            val id = notification.id(current)
            try {
                startForeground(id, notification.build(current, id), type)
                healthType = type and ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH != 0
                shownId = id
                true
            } catch (_: SecurityException) {
                false
            } catch (_: IllegalStateException) {
                // ForegroundServiceStartNotAllowedException.
                false
            }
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
        own = WorkoutOwn(store, watch)
        own.dropAcknowledged(snapshot, queue)
        WorkoutStatus.update { it.copy(loaded = true, routines = own.routines, begun = own.begun) }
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
        if (!waiting) return
        val wait =
            WatchLifetime.startsWaiting(
                openWithWorkout = store.openWithWorkout,
                hasWorkout = own.view(snapshot, queue) != null,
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
        enterForeground(ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
    }

    /** Leaves waiting: shows and measures the stored workout, and runs the timers. */
    private fun activate() {
        if (!waiting) return
        waiting = false
        lastActive = SystemClock.elapsedRealtime()
        lastUsed = lastActive
        gatt.lowPower = false
        // The system may refuse it in the background; then the next start from the screen gets it.
        if (!heart.allowed) heart.allowed = enterHealthForeground()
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
        when (val action = intent?.action) {
            null -> Unit
            ACTION_BEGIN -> intent.getStringExtra(EXTRA_FROM)?.let(::beginWorkout)
            ACTION_END ->
                view
                    ?.takeIf { it.workout.id == intent.getStringExtra(EXTRA_WORKOUT) && it.canFinish }
                    ?.let(::endWorkout)
            else -> onSetAction(action, intent)
        }
    }

    private fun onSetAction(
        action: String,
        intent: Intent,
    ) {
        val current = view ?: return
        val workout = intent.getStringExtra(EXTRA_WORKOUT)
        val set = intent.getStringExtra(EXTRA_SET)
        if (workout != current.workout.id || set == null) return
        // Guards against a tap that arrives twice, or after the phone changed the set.
        val target = current.workout.sets.find { it.id == set } ?: return
        used()
        act(action, intent, current, target)
    }

    private fun beginWorkout(from: String) {
        // Also a second tap: a workout is already shown.
        if (view != null) return
        val now = System.currentTimeMillis()
        val copy = own.begin(from, now) ?: return
        WearTestMode.log?.event("begin") {
            put("workout", copy.workout.id)
            put("from", from)
        }
        used()
        WorkoutStatus.update {
            it.copy(
                begun = own.begun,
                begunAtElapsedMs = lastUsed,
                ended = null,
                confirmation = null,
                turned = null,
                turnedLoad = null,
                numbersSetId = null,
            )
        }
        commit(queue.begin(copy.workout.id, from, copy.setIds, now))
        buzzer.tick()
    }

    private fun endWorkout(current: WatchView) {
        val id = current.workout.id
        val deleted = current.doneSets == 0
        WearTestMode.log?.event("end") {
            put("workout", id)
            put("done_sets", current.doneSets)
        }
        used()
        lastActive = lastUsed
        val ended =
            EndedHere(
                workoutId = id,
                seq = queue.nextSeq,
                deleted = deleted,
                waitUntilElapsedMs = if (gatt.subscribed) lastUsed + ACK_WAIT_MS else lastUsed,
            )
        if (deleted && (current.own || current.workout.begunOn == watch)) own.forgetLastBegun()
        // Before the workout goes: the screen must know why it went.
        WorkoutStatus.update {
            it.copy(
                ended = ended,
                begun = own.begun,
                confirmation = null,
                turned = null,
                turnedLoad = null,
                numbersSetId = null,
            )
        }
        commit(queue.end(id, System.currentTimeMillis()))
        buzzer.tick()
        // Its last samples, after the events.
        handler.removeCallbacks(resendHeart)
        sendHeart()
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
        val cardio = current.workout.exercises[target.ex].cardio
        val running = runs(target, cardio)
        // A timed or cardio set is started first, and only ticked by stopping its time.
        val held = timed || cardio
        when {
            // Without the time to get into position of a timed set.
            action == ACTION_START && !target.done && held && !running -> start(current, set, leadMs(timed))
            action == ACTION_CONFIRM && !target.done && (!held || running) ->
                confirm(intent, workout, target, recorded = cardio && target.recording)
            action == ACTION_UNDO && (target.done || target.startedMs != null) -> undo(workout, set)
        }
    }

    /** A recorded cardio set runs too, also without its start. */
    private fun runs(
        set: SnapshotSet,
        cardio: Boolean,
    ): Boolean = if (cardio) WatchCardio.running(set) else set.startedMs != null

    /** The time to get into position is only that of a timed set. */
    private fun leadMs(timed: Boolean): Long = if (timed) WatchWorkout.TIMER_LEAD_MS else 0

    private fun start(
        current: WatchView,
        set: String,
        leadMs: Long,
    ) {
        // Only the set to do can run.
        if (current.current?.let(current.workout.sets::get)?.id != set) return
        val workout = current.workout.id
        logTap("start", workout, set, null, null)
        WorkoutStatus.update { it.copy(confirmation = null) }
        commit(queue.start(workout, set, System.currentTimeMillis() + leadMs))
        buzzer.tick()
    }

    private fun confirm(
        intent: Intent,
        workout: String,
        target: SnapshotSet,
        recorded: Boolean,
    ) {
        val set = target.id
        val now = System.currentTimeMillis()
        // A recorded cardio set has its time from the machine.
        val startedMs = target.startedMs.takeUnless { recorded }
        val durationS = startedMs?.let { WatchWorkout.heldSeconds(it, now) }
        // Stopped before a full second: no set.
        if (startedMs != null && durationS == null) {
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
                numbersSetId = null,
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
        if (!cancel) {
            WorkoutStatus.update {
                it.copy(confirmation = null, turned = null, turnedLoad = null, numbersSetId = null)
            }
        }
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
        val parsed = WatchSnapshot.parse(json)
        if (parsed == null) {
            WatchRoutines.parse(json)?.let { onRoutines(it, json) }
            return
        }
        store.saveSnapshot(json)
        snapshot = parsed
        val left = queue.acknowledge(parsed.acks[watch])
        if (left != queue) {
            queue = left
            store.saveQueue(left)
        }
        own.dropAcknowledged(snapshot, queue)
        WorkoutStatus.update { it.copy(ended = it.ended?.acknowledged(queue)) }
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

    private fun onRoutines(
        list: WatchRoutines,
        json: String,
    ) {
        WearTestMode.log?.event("routines") {
            put("count", list.routines.size)
            put("made_ms", list.madeMs)
        }
        own.receive(list, json)
        WorkoutStatus.update { it.copy(routines = list, begun = own.begun) }
        // Answered even without events: it says which list the watch holds.
        sendQueue(answer = true)
    }

    private fun gapLeft(sentAt: Long) = (sentAt + RESEND_GAP_MS - SystemClock.elapsedRealtime()).coerceAtLeast(0)

    override fun onSubscriber(subscribed: Boolean) {
        // A subscription alone leaves a waiting watch waiting, and is no use of an abandoned workout.
        if (!waiting) used()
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

    private fun sendQueue(answer: Boolean = false) {
        if ((queue.events.isEmpty() && !answer) || !gatt.subscribed) return
        lastSentAt = SystemClock.elapsedRealtime()
        send(Outgoing.EVENTS, queue.message(watch, own.routines?.madeMs))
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
        view = if (waiting) null else own.view(snapshot, queue)
        if (view != null) lastActive = SystemClock.elapsedRealtime()
        val shown = view?.workout?.id
        WorkoutStatus.update { state ->
            // Another workout: what was said about the one finished here is over.
            state.copy(view = view, ended = state.ended?.takeIf { shown == null || shown == it.workoutId })
        }
        updateHeart()
        motion.update(view?.workout?.id, WatchWorkout.setToMeasure(view))
        buzzer.schedule(view?.restEndMs, view?.workout?.restBeep == true)
        val timed = WatchWorkout.running(view)
        val cardio =
            timed != null &&
                view
                    ?.workout
                    ?.exercises
                    ?.get(timed.ex)
                    ?.cardio == true
        buzzer.time(timed?.startedMs, timed?.goalS, cardio)
        signalDistanceGoal()
        showNotification()
    }

    /** A distance goal comes with a snapshot, not at a time: signalled with the first one that has it. */
    private fun signalDistanceGoal() {
        val current = view ?: return
        val set = current.current?.let(current.workout.sets::get) ?: return
        if (!current.workout.exercises[set.ex].cardio) return
        val signalled = store.goalsSignalled
        if (!WatchCardio.distanceGoalDue(set, set.id in signalled)) return
        store.goalsSignalled = signalled + set.id
        buzzer.goal()
    }

    private fun showNotification() {
        synchronized(notificationLock) {
            if (notification.id(view) != shownId && moveNotification()) return
            getSystemService(NotificationManager::class.java).notify(shownId, notification.build(view, shownId))
        }
    }

    private fun moveNotification(): Boolean {
        if (enterForeground(foregroundServiceType)) return true
        // A finished workout needs no sensor: the next start from the screen gets `health` back.
        if (view != null || !enterForeground(ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)) return false
        heart.allowed = healthType
        return true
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
        private const val ACTION_BEGIN = "io.github.lifttracker.wear.BEGIN"
        private const val ACTION_END = "io.github.lifttracker.wear.END"
        private const val EXTRA_FROM = "from"
        private const val ACK_WAIT_MS = 2_000L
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

        /** Starts a workout from the prepared one [from]. */
        fun beginWorkout(
            context: Context,
            from: String,
        ) {
            val intent = Intent(context, WorkoutService::class.java).setAction(ACTION_BEGIN).putExtra(EXTRA_FROM, from)
            context.startForegroundService(intent)
        }

        /** Finishes the workout, or throws it away without a set done. */
        fun endWorkout(
            context: Context,
            workout: String,
        ) {
            val intent = Intent(context, WorkoutService::class.java).setAction(ACTION_END)
            context.startForegroundService(intent.putExtra(EXTRA_WORKOUT, workout))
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
