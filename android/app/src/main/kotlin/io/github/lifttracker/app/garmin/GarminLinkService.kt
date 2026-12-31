// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.garmin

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
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * Runs as long as the Garmin option is on, with or without a workout: keeps the process, and with it the server
 * and the page, from being frozen or killed. Its type, `connectedDevice`, needs no permission asked from the
 * user: `CHANGE_NETWORK_STATE` in the manifest is enough for Android.
 */
class GarminLinkService : Service() {
    private val scope: CoroutineScope = MainScope()
    private var job: Job? = null

    private val container get() = (application as LiftTrackerApplication).container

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
                notification(container.garmin.state.value),
                ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE,
            )
        } catch (_: IllegalStateException) {
            // Android 12 and later may refuse it when it restarts the service: opening the app starts it again.
            stopSelf()
            return START_NOT_STICKY
        }
        // Restarted by Android after the option was turned off.
        if (!container.garmin.enabled.value) {
            stop()
            return START_NOT_STICKY
        }
        container.garmin.serviceRunning = true
        if (job?.isActive != true) job = scope.launch { run() }
        return START_STICKY
    }

    override fun onDestroy() {
        container.garmin.serviceRunning = false
        scope.cancel()
    }

    /** Keeps the notification up to date until the option is turned off. */
    private suspend fun run() {
        val link = container.garmin
        val notifications =
            scope.launch {
                link.state.collect {
                    getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notification(it))
                }
            }
        link.enabled.first { !it }
        notifications.cancel()
        stop()
    }

    private fun stop() {
        container.garmin.serviceRunning = false
        stopSelf()
    }

    private fun createChannel() {
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL_ID, getString(R.string.garmin_channel), NotificationManager.IMPORTANCE_LOW),
        )
    }

    private fun notification(state: GarminState): Notification {
        val open =
            PendingIntent.getActivity(
                this,
                0,
                Intent(this, MainActivity::class.java)
                    .setAction(garminTapAction(state))
                    .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_IMMUTABLE,
            )
        return NotificationCompat
            .Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(getString(R.string.garmin_channel))
            .setContentText(getString(garminStateText(state)))
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setLocalOnly(true)
            .build()
    }

    private companion object {
        const val CHANNEL_ID = "garmin_link"
        const val NOTIFICATION_ID = 32
    }
}

/** Where a tap on the notification leads: to the question while a watch asks, to the workout otherwise. */
fun garminTapAction(state: GarminState): String =
    if (state is GarminState.Asking) MainActivity.ACTION_OPEN_WATCH else MainActivity.ACTION_OPEN_WORKOUT

/** How a state of the link is told to the user. */
fun garminStateText(state: GarminState): Int =
    when (state) {
        GarminState.Off -> R.string.garmin_state_off
        GarminState.Waiting -> R.string.garmin_state_waiting
        is GarminState.Asking -> R.string.garmin_state_asking
        GarminState.Connected -> R.string.garmin_state_connected
        GarminState.PortTaken -> R.string.garmin_state_port_taken
    }
