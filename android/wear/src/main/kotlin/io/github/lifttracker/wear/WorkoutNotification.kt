// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status
import io.github.lifttracker.core.watch.WatchView

/** The notification of the workout service, also the ongoing activity shown on the watch face. */
class WorkoutNotification(
    private val context: Context,
) {
    fun createChannel() {
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(
                CHANNEL_ID,
                context.getString(R.string.workout_channel),
                NotificationManager.IMPORTANCE_LOW,
            ),
        )
    }

    /** The status is the running rest, or else the next exercise. */
    fun build(view: WatchView?): Notification {
        val open =
            PendingIntent.getActivity(
                context,
                0,
                Intent(context, WorkoutActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE,
            )
        val next =
            view?.current?.let { view.workout.exercises[view.workout.sets[it].ex].name }
                ?: context.getString(if (view == null) R.string.workout_none else R.string.workout_complete)
        val builder =
            NotificationCompat
                .Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_launcher_foreground)
                .setContentTitle(context.getString(R.string.app_name))
                .setContentText(next)
                .setCategory(NotificationCompat.CATEGORY_WORKOUT)
                .setContentIntent(open)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        val restLeft = view?.restEndMs?.minus(System.currentTimeMillis()) ?: 0
        val part =
            if (restLeft > 0) {
                Status.TimerPart(SystemClock.elapsedRealtime() + restLeft)
            } else {
                Status.TextPart(next)
            }
        OngoingActivity
            .Builder(context, ID, builder)
            .setStaticIcon(R.drawable.ic_launcher_foreground)
            .setTouchIntent(open)
            .setStatus(
                Status
                    .Builder()
                    .addTemplate("#status#")
                    .addPart("status", part)
                    .build(),
            ).build()
            .apply(context)
        return builder.build()
    }

    companion object {
        const val ID = 3
        private const val CHANNEL_ID = "workout"
    }
}
