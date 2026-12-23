// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import io.github.lifttracker.app.MainActivity
import io.github.lifttracker.app.R

private const val CHANNEL_ID = "treadmill_stop_warning"
private const val NOTIFICATION_ID = 31

/**
 * The warning that the belt may still be moving, heads-up with sound and vibration. Without the
 * notification permission nothing is shown and nothing fails.
 */
class BeltStopNotification(
    context: Context,
) : BeltWarningSink {
    private val context = context.applicationContext
    private val manager get() = context.getSystemService(NotificationManager::class.java)

    override fun warn() {
        val channel =
            NotificationChannel(
                CHANNEL_ID,
                context.getString(R.string.treadmill_belt_warning_channel),
                NotificationManager.IMPORTANCE_HIGH,
            ).apply { enableVibration(true) }
        manager.createNotificationChannel(channel)
        val open =
            PendingIntent.getActivity(
                context,
                0,
                Intent(context, MainActivity::class.java)
                    .setAction(MainActivity.ACTION_OPEN_TREADMILL)
                    .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE,
            )
        val text = context.getString(R.string.treadmill_belt_warning_text)
        manager.notify(
            NOTIFICATION_ID,
            NotificationCompat
                .Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(context.getString(R.string.treadmill_belt_warning_title))
                .setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setContentIntent(open)
                .setAutoCancel(true)
                .build(),
        )
    }

    override fun clear() {
        manager.cancel(NOTIFICATION_ID)
    }
}
