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
import io.github.lifttracker.core.cardio.SilenceWarning

private const val CHANNEL_ID = "heart_rate_warning"
private const val NOTIFICATION_ID = 30

/**
 * The warning that the heart rate is missing, heads-up with sound and vibration. The recording
 * service keeps the process awake, so it is given with the screen off too. Without the
 * notification permission nothing is shown and nothing fails.
 */
class HeartWarningNotification(
    context: Context,
) : HeartWarningSink {
    private val context = context.applicationContext
    private val manager get() = context.getSystemService(NotificationManager::class.java)

    override fun warn(warning: SilenceWarning) {
        val channel =
            NotificationChannel(
                CHANNEL_ID,
                context.getString(R.string.treadmill_warning_channel),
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
        val text =
            context.getString(
                when (warning) {
                    SilenceWarning.WILL_LOWER -> R.string.treadmill_silence_lower
                    SilenceWarning.INCLINE_STAYS -> R.string.treadmill_silence_stays
                },
            )
        manager.notify(
            NOTIFICATION_ID,
            NotificationCompat
                .Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(context.getString(R.string.treadmill_silence_title))
                .setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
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
