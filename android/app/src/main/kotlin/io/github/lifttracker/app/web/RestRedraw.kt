// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper

private const val EXTRA_END = "end"
private const val EXTRA_START = "start"
private const val EXTRA_TITLE = "title"
private const val EXTRA_TEXT = "text"

/** How often the bar moves while the process runs. */
private const val RUNNING_STEP_MS = 1_000L

/** How often it is redrawn by alarm; Android does not plan an alarm closer than this. */
private const val FROZEN_STEP_MS = 5_000L

/**
 * Posts the countdown and redraws its bar until the rest ends. A handler does it while the process runs. The
 * system freezes the app in the background, so an alarm does it too: it does not wake the phone, and it
 * carries the rest, so it also works after the process is gone. A notification swiped away stays away.
 * Used on the main thread only.
 */
internal object RestRedraw {
    private val handler by lazy { Handler(Looper.getMainLooper()) }

    /** The rest shown by this process; null in a new one, which takes what the alarm says. */
    private var current: Rest? = null
    private var ended = false

    fun begin(
        context: Context,
        rest: Rest,
    ) {
        current = rest
        ended = false
        post(context, rest, System.currentTimeMillis())
        handler.removeCallbacksAndMessages(null)
        handler.postDelayed(
            object : Runnable {
                override fun run() {
                    if (redraw(context, rest)) handler.postDelayed(this, RUNNING_STEP_MS)
                }
            },
            RUNNING_STEP_MS,
        )
        plan(context, rest)
    }

    /** No more redraws: the rest was stopped, replaced or is over. */
    fun end(context: Context) {
        current = null
        ended = true
        handler.removeCallbacksAndMessages(null)
        context.getSystemService(AlarmManager::class.java).cancel(tick(context, null))
    }

    fun onAlarm(
        context: Context,
        intent: Intent,
    ) {
        val rest =
            Rest(
                endEpochMs = intent.getLongExtra(EXTRA_END, 0),
                title = intent.getStringExtra(EXTRA_TITLE).orEmpty(),
                text = intent.getStringExtra(EXTRA_TEXT).orEmpty(),
                startEpochMs = intent.getLongExtra(EXTRA_START, 0),
            )
        if (redraw(context, rest)) plan(context, rest)
    }

    /** Whether the notification was drawn again, so that there is a next time. */
    private fun redraw(
        context: Context,
        rest: Rest,
    ): Boolean {
        // A late call for a rest that was stopped or replaced changes nothing.
        if (ended || (current != null && current != rest)) return false
        val now = System.currentTimeMillis()
        val manager = context.getSystemService(NotificationManager::class.java)
        // Not there: swiped away (possible since Android 14), cancelled or not allowed.
        val shown = now < rest.endEpochMs && manager.activeNotifications.any { it.id == TIMER_ID }
        if (shown) post(context, rest, now) else end(context)
        return shown
    }

    private fun post(
        context: Context,
        rest: Rest,
        now: Long,
    ) {
        context.getSystemService(NotificationManager::class.java).notify(TIMER_ID, countdown(context, rest, now))
    }

    private fun plan(
        context: Context,
        rest: Rest,
    ) {
        val at = System.currentTimeMillis() + FROZEN_STEP_MS
        // The end has its own alarm.
        if (at >= rest.endEpochMs) return
        val alarms = context.getSystemService(AlarmManager::class.java)
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()
        if (exact) {
            alarms.setExact(AlarmManager.RTC, at, tick(context, rest))
        } else {
            alarms.set(AlarmManager.RTC, at, tick(context, rest))
        }
    }

    private fun tick(
        context: Context,
        rest: Rest?,
    ): PendingIntent {
        val intent = Intent(context, RestTickReceiver::class.java)
        if (rest != null) {
            intent
                .putExtra(EXTRA_END, rest.endEpochMs)
                .putExtra(EXTRA_START, rest.startEpochMs)
                .putExtra(EXTRA_TITLE, rest.title)
                .putExtra(EXTRA_TEXT, rest.text)
        }
        return PendingIntent.getBroadcast(
            context,
            0,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}

/** The alarm that redraws the bar of a rest. */
class RestTickReceiver : BroadcastReceiver() {
    override fun onReceive(
        context: Context,
        intent: Intent,
    ) = RestRedraw.onAlarm(context.applicationContext, intent)
}
