// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.watch

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.MainActivity
import io.github.lifttracker.app.R
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Runs while the watch option is on and a workout is in progress: keeps the Bluetooth link, and with it the
 * process and the page, alive with the screen off.
 */
class WatchLinkService : Service() {
    private val scope: CoroutineScope = MainScope()
    private var job: Job? = null

    private val link get() = (application as LiftTrackerApplication).container.watch

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int,
    ): Int {
        createChannel()
        try {
            ServiceCompat.startForeground(
                this,
                NOTIFICATION_ID,
                notification(link.state.value),
                ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE,
            )
        } catch (_: SecurityException) {
            // The Bluetooth permission was taken away.
            stopSelf()
            return START_NOT_STICKY
        }
        link.serviceRunning = true
        if (job?.isActive != true) job = scope.launch { run() }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        link.serviceRunning = false
        // The connection unsubscribes and closes while it is cancelled.
        scope.cancel()
        link.refresh()
    }

    private suspend fun run() {
        val connection = scope.launch { WatchConnection(link).run() }
        val notifications =
            scope.launch {
                link.state.collect {
                    getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notification(it))
                }
            }
        combine(link.enabled, link.published, ::Pair)
            .collectLatest { (on, snapshot) ->
                if (on && snapshot?.running == true) return@collectLatest
                if (on && snapshot != null) {
                    // Leave time for the last snapshot to be written, and for the watch to answer it: it sends its
                    // last heart rate samples then, and the page publishes their `heart_acks`, which starts
                    // this wait again.
                    withTimeoutOrNull(LINGER_MS) {
                        link.written.first { it >= snapshot.version }
                        delay(ANSWER_MS)
                    }
                }
                connection.cancel()
                notifications.cancel()
                link.serviceRunning = false
                job?.cancel()
                stopSelf()
            }
    }

    private fun createChannel() {
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL_ID, getString(R.string.watch_channel), NotificationManager.IMPORTANCE_LOW),
        )
    }

    private fun notification(state: WatchLinkState): Notification {
        val open =
            PendingIntent.getActivity(
                this,
                0,
                Intent(this, MainActivity::class.java)
                    .setAction(MainActivity.ACTION_OPEN_WORKOUT)
                    .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_IMMUTABLE,
            )
        return NotificationCompat
            .Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentTitle(getString(R.string.watch_title))
            .setContentText(getString(watchStateText(state)))
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setLocalOnly(true)
            .build()
    }

    private companion object {
        const val CHANNEL_ID = "watch_link"
        const val NOTIFICATION_ID = 30
        const val LINGER_MS = 60_000L
        const val ANSWER_MS = 10_000L
    }
}

/** How a state of the link is told to the user. */
fun watchStateText(state: WatchLinkState): Int =
    when (state) {
        WatchLinkState.OFF -> R.string.watch_state_off
        WatchLinkState.SEARCHING -> R.string.watch_state_searching
        WatchLinkState.CONNECTED -> R.string.watch_state_connected
        WatchLinkState.NO_PERMISSION -> R.string.watch_state_no_permission
        WatchLinkState.BLUETOOTH_OFF -> R.string.watch_state_bluetooth_off
    }
