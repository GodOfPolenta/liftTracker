// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status
import io.github.lifttracker.core.watch.WatchView
import io.github.lifttracker.core.watch.WatchWorkout

/** The notification of the workout service. Only with a workout is it also the ongoing activity on the watch face. */
class WorkoutNotification(
    private val context: Context,
) {
    fun createChannel() {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ID,
                context.getString(R.string.workout_channel),
                NotificationManager.IMPORTANCE_LOW,
            ),
        )
        manager.createNotificationChannel(
            NotificationChannel(
                WAITING_CHANNEL_ID,
                context.getString(R.string.workout_waiting_start),
                NotificationManager.IMPORTANCE_MIN,
            ),
        )
    }

    /** Not the same for both: the workout one must be removed for its ongoing activity to end. */
    fun id(view: WatchView?): Int = if (view == null) WAITING_ID else WORKOUT_ID

    fun build(
        view: WatchView?,
        id: Int,
    ): Notification = if (view == null) buildWaiting() else buildWorkout(view, id)

    /** Silent and not on the watch face: there is no workout to go back to. */
    private fun buildWaiting(): Notification =
        NotificationCompat
            .Builder(context, WAITING_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.getString(R.string.app_name))
            .setContentText(context.getString(R.string.workout_waiting_start))
            .setContentIntent(openWorkoutScreen(context))
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setSilent(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()

    /** The status is the running rest or timed set, or else the next exercise. */
    private fun buildWorkout(
        view: WatchView,
        id: Int,
    ): Notification {
        val open = openWorkoutScreen(context)
        val next =
            view.current?.let { view.workout.exercises[view.workout.sets[it].ex].name }
                ?: context.getString(R.string.workout_complete)
        val builder =
            NotificationCompat
                .Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(context.getString(R.string.app_name))
                .setContentText(next)
                .setCategory(NotificationCompat.CATEGORY_WORKOUT)
                .setContentIntent(open)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        val now = System.currentTimeMillis()
        val restLeft = view.restEndMs?.minus(now) ?: 0
        val startedMs = WatchWorkout.running(view)?.startedMs
        val part =
            when {
                // To the start of the time, then counting up.
                startedMs != null && startedMs > now ->
                    Status.TimerPart(SystemClock.elapsedRealtime() + startedMs - now)
                startedMs != null -> Status.StopwatchPart(SystemClock.elapsedRealtime() - (now - startedMs))
                restLeft > 0 -> Status.TimerPart(SystemClock.elapsedRealtime() + restLeft)
                else -> Status.TextPart(next)
            }
        OngoingActivity
            .Builder(context, id, builder)
            .setStaticIcon(R.drawable.ic_notification)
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
        private const val WORKOUT_ID = 3
        private const val WAITING_ID = 5
        private const val CHANNEL_ID = "workout"
        private const val WAITING_CHANNEL_ID = "workout_waiting"
    }
}
