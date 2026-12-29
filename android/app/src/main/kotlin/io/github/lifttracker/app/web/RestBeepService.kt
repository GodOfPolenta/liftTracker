// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioTrack
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.ServiceCompat
import io.github.lifttracker.core.sound.RestBeep

private const val EXTRA_NEXT = "next"
private const val EXTRA_ON_WATCH = "on_watch"
private const val EXTRA_NUMBER = "number"

/** Time for the output to play what it holds before the track is released. */
private const val TAIL_MS = 500L

/**
 * Numbers the beeps asked for. A service started but not yet in the foreground cannot be stopped, so a stop
 * is remembered and applied when it gets there.
 */
internal class BeepStarts {
    private var last = 0
    private var stopped = 0

    fun next(): Int = ++last

    fun stop() {
        stopped = last
    }

    fun isStopped(number: Int): Boolean = number <= stopped
}

/**
 * Plays the beep at the end of a rest (docs/app-host.md, "The beep"). Android 17 silences an app in the
 * background without a foreground service; the notification of the end of the rest is this one's, and stays
 * when it stops. Used on the main thread only.
 */
class RestBeepService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var track: AudioTrack? = null
    private var startId = 0

    private val done = Runnable { end(ServiceCompat.STOP_FOREGROUND_DETACH) }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int,
    ): Int {
        this.startId = startId
        silence()
        val next = intent?.getStringExtra(EXTRA_NEXT).orEmpty()
        val onWatch = intent?.getBooleanExtra(EXTRA_ON_WATCH, false) ?: false
        if (!enterForeground(next, onWatch)) {
            notifyWithSound(next, onWatch)
            stopSelf(startId)
        } else if (starts.isStopped(intent?.getIntExtra(EXTRA_NUMBER, 0) ?: 0)) {
            end(ServiceCompat.STOP_FOREGROUND_REMOVE)
        } else {
            running = this
            track = playRestBeep()
            if (track == null) {
                end(ServiceCompat.STOP_FOREGROUND_REMOVE)
                notifyWithSound(next, onWatch)
            } else {
                handler.postDelayed(done, RestBeep.DURATION_MS + TAIL_MS)
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        silence()
        if (running === this) running = null
    }

    private fun enterForeground(
        next: String,
        onWatch: Boolean,
    ): Boolean =
        try {
            ServiceCompat.startForeground(
                this,
                OVER_ID,
                restOver(this, next, onWatch, beep = true),
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK,
            )
            true
        } catch (_: SecurityException) {
            false
        } catch (_: IllegalStateException) {
            // ForegroundServiceStartNotAllowedException.
            false
        }

    private fun notifyWithSound(
        next: String,
        onWatch: Boolean,
    ) = getSystemService(NotificationManager::class.java)
        .notify(OVER_ID, restOver(this, next, onWatch, beep = false))

    private fun silence() {
        handler.removeCallbacks(done)
        track?.release()
        track = null
    }

    private fun end(notification: Int) {
        silence()
        ServiceCompat.stopForeground(this, notification)
        // Not if another start is on its way.
        stopSelf(startId)
    }

    companion object {
        private val starts = BeepStarts()
        private var running: RestBeepService? = null

        /** False when the system does not let the service start: the caller then notifies by itself. */
        fun start(
            context: Context,
            next: String,
            onWatch: Boolean,
        ): Boolean {
            val intent =
                Intent(context, RestBeepService::class.java)
                    .putExtra(EXTRA_NEXT, next)
                    .putExtra(EXTRA_ON_WATCH, onWatch)
                    .putExtra(EXTRA_NUMBER, starts.next())
            return try {
                context.startForegroundService(intent)
                true
            } catch (_: SecurityException) {
                false
            } catch (_: IllegalStateException) {
                false
            }
        }

        /** Ends the beep and removes its notification. */
        fun stop() {
            starts.stop()
            running?.end(ServiceCompat.STOP_FOREGROUND_REMOVE)
            running = null
        }
    }
}
