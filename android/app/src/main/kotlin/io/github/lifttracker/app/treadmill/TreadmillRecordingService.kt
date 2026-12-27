// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.MainActivity
import io.github.lifttracker.app.R
import io.github.lifttracker.core.ftms.MachineKind
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/**
 * Keeps the process and the Bluetooth link alive while a session is recorded, with the screen
 * off too. The session itself lives in [TreadmillRecording].
 */
class TreadmillRecordingService : Service() {
    private val scope: CoroutineScope = MainScope()
    private var watcher: Job? = null
    private var wakeLock: PowerManager.WakeLock? = null

    private val recording get() = (application as LiftTrackerApplication).container.treadmill

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int,
    ): Int {
        if (intent?.action == ACTION_STOP) recording.endNow()
        createChannel()
        // Must be called after every start, even when there is nothing left to record.
        ServiceCompat.startForeground(
            this,
            NOTIFICATION_ID,
            notification(recording.state.value),
            ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE,
        )
        if (!recording.state.value.needsService) {
            stopSelf()
            return START_NOT_STICKY
        }
        holdWakeLock()
        watcher?.cancel()
        watcher =
            scope.launch(Dispatchers.Main.immediate) {
                recording.state
                    .map { Triple(it.needsService, it.reconnecting, it.stoppingBelt) }
                    .distinctUntilChanged()
                    .collect { (active, _, _) ->
                        if (active) {
                            getSystemService(NotificationManager::class.java)
                                .notify(NOTIFICATION_ID, notification(recording.state.value))
                        } else {
                            stopSelf()
                        }
                    }
            }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        scope.cancel()
        wakeLock?.takeIf { it.isHeld }?.release()
        wakeLock = null
    }

    /** A session is recorded, or the belt is still being checked after one. */
    private val TreadmillState.needsService get() = phase == TreadmillPhase.RECORDING || stoppingBelt

    /** Without it the reconnection attempts and their 2 minute limit pause while the phone sleeps. */
    private fun holdWakeLock() {
        if (wakeLock != null) return
        wakeLock =
            getSystemService(PowerManager::class.java)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "liftTracker:treadmill")
                .apply { acquire(WAKE_LOCK_LIMIT_MS) }
    }

    private fun createChannel() {
        val channel =
            NotificationChannel(
                CHANNEL_ID,
                getString(R.string.treadmill_channel),
                NotificationManager.IMPORTANCE_LOW,
            )
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    private fun notification(state: TreadmillState): Notification {
        val open =
            PendingIntent.getActivity(
                this,
                0,
                Intent(this, MainActivity::class.java)
                    .setAction(MainActivity.ACTION_OPEN_TREADMILL)
                    .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE,
            )
        val stop =
            PendingIntent.getService(
                this,
                0,
                Intent(this, TreadmillRecordingService::class.java).setAction(ACTION_STOP),
                PendingIntent.FLAG_IMMUTABLE,
            )
        val kind = state.kind ?: MachineKind.TREADMILL
        val end = if (kind == MachineKind.TREADMILL) R.string.treadmill_end_save else R.string.machine_end_save
        val recorded = state.phase == TreadmillPhase.RECORDING
        val text =
            when {
                !recorded -> R.string.treadmill_stopping
                state.reconnecting -> R.string.treadmill_reconnecting
                else -> R.string.treadmill_recording
            }
        return NotificationCompat
            .Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(getString(machineName(kind)))
            .setContentText(getString(text))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            // The elapsed time counts up by itself.
            .setUsesChronometer(recorded)
            .setWhen(state.startedAtMs ?: System.currentTimeMillis())
            .setContentIntent(open)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .apply { if (recorded) addAction(0, getString(end), stop) }
            .build()
    }

    companion object {
        private const val CHANNEL_ID = "treadmill_recording"
        private const val NOTIFICATION_ID = 1
        private const val ACTION_STOP = "io.github.lifttracker.app.treadmill.STOP"
        private const val WAKE_LOCK_LIMIT_MS = 12 * 60 * 60 * 1000L

        /**
         * Android refuses this from the background: the session goes on in the process, and the
         * next time the app is in the foreground it tries again.
         */
        fun start(context: Context) {
            try {
                ContextCompat.startForegroundService(context, Intent(context, TreadmillRecordingService::class.java))
            } catch (_: IllegalStateException) {
                // ForegroundServiceStartNotAllowedException, Android 12 and later.
            }
        }
    }
}
