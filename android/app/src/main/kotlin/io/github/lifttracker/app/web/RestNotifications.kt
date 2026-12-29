// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.MainActivity
import io.github.lifttracker.app.R
import kotlin.math.roundToInt

private const val TIMER_CHANNEL = "rest_timer"
private const val OVER_CHANNEL = "rest_over"

/** The same without sound: the app plays the beep itself. */
private const val BEEP_CHANNEL = "rest_over_beep"
internal const val TIMER_ID = 20
internal const val OVER_ID = 21
private const val EXTRA_TITLE = "title"
private const val EXTRA_TEXT = "text"

/** The steps of the bar, fine enough for a long rest across a wide screen. */
private const val BAR_STEPS = 1000

/** How long the countdown may outlive its end when the alarm is late. */
private const val LATE_LIMIT_MS = 60_000L

/**
 * The countdown notification, with the bar that [RestRedraw] keeps up to date, and the alarm that ends it.
 * The alarm, not a timer of the process, gives the signal, so it works with the screen off and if the
 * process is gone. Without the notification permission nothing is shown and nothing fails.
 */
class RestNotifications(
    context: Context,
) : RestSink {
    private val context = context.applicationContext
    private val manager get() = context.getSystemService(NotificationManager::class.java)
    private val alarms get() = context.getSystemService(AlarmManager::class.java)

    override fun show(rest: Rest) {
        createChannels(context)
        RestRedraw.begin(context, rest)
        val signal = signal(rest)
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()
        if (exact) {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, rest.endEpochMs, signal)
        } else {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, rest.endEpochMs, signal)
        }
    }

    override fun cancel() {
        RestRedraw.end(context)
        alarms.cancel(signal(null))
        // Before the notification goes: that of a foreground service is not removed by cancel().
        RestBeepService.stop()
        manager.cancel(TIMER_ID)
        manager.cancel(OVER_ID)
    }

    private fun signal(rest: Rest?): PendingIntent {
        val intent = Intent(context, RestOverReceiver::class.java)
        if (rest != null) intent.putExtra(EXTRA_TITLE, rest.title).putExtra(EXTRA_TEXT, rest.text)
        return PendingIntent.getBroadcast(
            context,
            0,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}

/**
 * The end of a rest: the countdown is replaced by a heads-up notification with sound and vibration, or, with the
 * beep on, by one without sound that [RestBeepService] posts while it beeps.
 */
class RestOverReceiver : BroadcastReceiver() {
    override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        createChannels(context)
        val next =
            listOfNotNull(intent.getStringExtra(EXTRA_TITLE), intent.getStringExtra(EXTRA_TEXT))
                .filter { it.isNotBlank() }
                .joinToString(" · ")
        val manager = context.getSystemService(NotificationManager::class.java)
        RestRedraw.end(context)
        manager.cancel(TIMER_ID)
        val container = (context.applicationContext as LiftTrackerApplication).container
        // With the watch connected it vibrates by itself: this must not be mirrored to it as well.
        val onWatch = container.watch.isConnected
        if (container.restBeep.on && RestBeepService.start(context, next, onWatch)) return
        manager.notify(OVER_ID, restOver(context, next, onWatch, beep = false))
    }
}

/** The end of a rest; with [beep] the notification has no sound of its own. */
internal fun restOver(
    context: Context,
    next: String,
    onWatch: Boolean,
    beep: Boolean,
): Notification =
    builder(context, if (beep) BEEP_CHANNEL else OVER_CHANNEL, context.getString(R.string.rest_over_title), next)
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setCategory(NotificationCompat.CATEGORY_REMINDER)
        .setDefaults(if (beep) NotificationCompat.DEFAULT_VIBRATE else NotificationCompat.DEFAULT_ALL)
        .setAutoCancel(true)
        .setLocalOnly(onWatch)
        // Without it a foreground service's notification may be shown seconds later.
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .build()

/** The countdown as it looks at [nowEpochMs]. */
internal fun countdown(
    context: Context,
    rest: Rest,
    nowEpochMs: Long,
): Notification =
    builder(context, TIMER_CHANNEL, rest.title, rest.text)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
        // The time left is in the content: the header must not show it a second time.
        .setWhen(rest.endEpochMs)
        .setShowWhen(false)
        .setStyle(NotificationCompat.DecoratedCustomViewStyle())
        .setCustomContentView(restViews(context, R.layout.notification_rest, rest, nowEpochMs))
        .setCustomBigContentView(restViews(context, R.layout.notification_rest_big, rest, nowEpochMs))
        .setTimeoutAfter(rest.endEpochMs - nowEpochMs + LATE_LIMIT_MS)
        .build()

internal fun restViews(
    context: Context,
    layout: Int,
    rest: Rest,
    nowEpochMs: Long,
): RemoteViews =
    RemoteViews(context.packageName, layout).apply {
        setTextViewText(R.id.rest_title, rest.title)
        setTextViewText(R.id.rest_text, rest.text)
        setViewVisibility(R.id.rest_text, if (rest.text.isBlank()) View.GONE else View.VISIBLE)
        val base = SystemClock.elapsedRealtime() + (rest.endEpochMs - nowEpochMs)
        setChronometer(R.id.rest_time, base, null, true)
        setChronometerCountDown(R.id.rest_time, true)
        setProgressBar(R.id.rest_bar, BAR_STEPS, (rest.left(nowEpochMs) * BAR_STEPS).roundToInt(), false)
    }

private fun createChannels(context: Context) {
    val timer =
        NotificationChannel(
            TIMER_CHANNEL,
            context.getString(R.string.rest_channel),
            NotificationManager.IMPORTANCE_LOW,
        )
    val over =
        NotificationChannel(
            OVER_CHANNEL,
            context.getString(R.string.rest_over_channel),
            NotificationManager.IMPORTANCE_HIGH,
        ).apply { enableVibration(true) }
    val beep =
        NotificationChannel(
            BEEP_CHANNEL,
            context.getString(R.string.rest_over_beep_channel),
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            enableVibration(true)
            setSound(null, null)
        }
    context.getSystemService(NotificationManager::class.java).createNotificationChannels(listOf(timer, over, beep))
}

private fun builder(
    context: Context,
    channel: String,
    title: String,
    text: String,
): NotificationCompat.Builder {
    val open =
        PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java)
                .setAction(MainActivity.ACTION_OPEN_WORKOUT)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_IMMUTABLE,
        )
    return NotificationCompat
        .Builder(context, channel)
        .setSmallIcon(R.drawable.ic_notification)
        .setContentTitle(title)
        .setContentText(text)
        .setContentIntent(open)
}
