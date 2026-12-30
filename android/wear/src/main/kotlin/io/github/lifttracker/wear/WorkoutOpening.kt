// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationCompat
import io.github.lifttracker.core.watch.SnapshotWorkout
import io.github.lifttracker.core.watch.WatchOpening
import kotlinx.serialization.json.put

/** Extra of the workout screen's intent: turn the display on, the watch opened it by itself. */
const val EXTRA_TURN_SCREEN_ON = "turn_screen_on"

/** Opens the workout screen when a new workout arrives from the phone. */
class WorkoutOpening(
    private val context: Context,
    private val store: WorkoutStore,
) {
    private val notifications = context.getSystemService(NotificationManager::class.java)
    private val power = context.getSystemService(PowerManager::class.java)

    /** For each snapshot of the phone, with the workout now shown, or null. True when it opened the screen. */
    fun onSnapshot(workout: SnapshotWorkout?): Boolean {
        if (workout == null) {
            cancel(context)
            return false
        }
        val open =
            WatchOpening.shouldOpen(
                enabled = store.openWithWorkout,
                workout = workout.id,
                lastShown = store.shownWorkout,
                // Left in front with the display off or dimmed, nobody sees it: it still has to call.
                screenOpen = WorkoutStatus.screenOpen && power.isInteractive,
                begunOn = workout.begunOn,
                watch = store.watchId.toHexString(),
            )
        store.shownWorkout = workout.id
        return open && open(workout.name)
    }

    private fun open(name: String): Boolean {
        val screen = workoutScreen(context).putExtra(EXTRA_TURN_SCREEN_ON, true)
        // Lets an app in the background start a screen.
        val allowed = Settings.canDrawOverlays(context)
        WearTestMode.log?.event("opening") { put("how", if (allowed) "activity" else "notification") }
        notify(name, screen)
        if (allowed) context.startActivity(screen)
        return allowed
    }

    private fun notify(
        name: String,
        screen: Intent,
    ) {
        val title = context.getString(R.string.workout_started)
        val channel = NotificationChannel(CHANNEL_ID, title, NotificationManager.IMPORTANCE_HIGH)
        channel.enableVibration(true)
        notifications.createNotificationChannel(channel)
        // Its own request code: extras alone do not make it another intent than the other notifications'.
        val intent =
            PendingIntent.getActivity(
                context,
                REQUEST_CODE,
                screen,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        notifications.notify(
            ID,
            NotificationCompat
                .Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title)
                .setContentText(name)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_WORKOUT)
                .setContentIntent(intent)
                .setFullScreenIntent(intent, true)
                .setAutoCancel(true)
                .build(),
        )
    }

    companion object {
        private const val ID = 4
        private const val REQUEST_CODE = 1
        private const val CHANNEL_ID = "workout_opening"

        fun cancel(context: Context) = context.getSystemService(NotificationManager::class.java).cancel(ID)
    }
}
