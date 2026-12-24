// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.content.Context
import android.os.Handler
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibratorManager
import kotlin.math.abs

/**
 * The vibrations of a workout. The end of a rest is signalled with the screen off too: a partial wake lock
 * is held for the rest only, with a timeout. Call it from [handler]'s thread.
 */
class WorkoutBuzzer(
    context: Context,
    private val handler: Handler,
    /** Called when a rest ends. */
    private val onRestOver: () -> Unit,
) {
    private val vibrator = context.getSystemService(VibratorManager::class.java).defaultVibrator
    private val wakeLock =
        context
            .getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "liftTracker:rest")
            .apply { setReferenceCounted(false) }

    private var scheduled: Long? = null
    private var signalled = 0L

    private val restOver =
        Runnable {
            val end = scheduled ?: return@Runnable
            signal(end)
            release()
            onRestOver()
        }

    fun schedule(endMs: Long?) {
        if (endMs == scheduled) return
        cancel()
        scheduled = endMs
        if (endMs == null) return
        val left = endMs - System.currentTimeMillis()
        if (left <= 0) {
            signal(endMs)
        } else if (left <= MAX_REST_MS) {
            wakeLock.acquire(left + WAKE_MARGIN_MS)
            handler.postDelayed(restOver, left)
        }
    }

    fun cancel() {
        handler.removeCallbacks(restOver)
        scheduled = null
        release()
    }

    /** A set was confirmed. */
    fun tick() = vibrate(VibrationEffect.createOneShot(TICK_MS, VibrationEffect.DEFAULT_AMPLITUDE))

    /** The watch opened a workout by itself. */
    fun opened() = vibrate(VibrationEffect.createOneShot(OPENED_MS, VibrationEffect.DEFAULT_AMPLITUDE))

    private fun signal(endMs: Long) {
        // Not for a rest that ended a while ago, and only once when the phone moves the end a little.
        if (System.currentTimeMillis() - endMs > LATE_LIMIT_MS || abs(endMs - signalled) < LATE_LIMIT_MS) return
        signalled = endMs
        vibrate(VibrationEffect.createWaveform(PULSE_TIMINGS, PULSE_AMPLITUDES, -1))
    }

    private fun vibrate(effect: VibrationEffect) {
        // The alarm usage is allowed to vibrate while the app is not on screen.
        vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
    }

    private fun release() {
        if (wakeLock.isHeld) wakeLock.release()
    }

    private companion object {
        const val TICK_MS = 40L
        const val OPENED_MS = 250L
        const val LATE_LIMIT_MS = 5_000L
        const val WAKE_MARGIN_MS = 2_000L
        const val MAX_REST_MS = 30 * 60 * 1_000L
        val PULSE_TIMINGS = longArrayOf(0, 400, 200, 400)
        val PULSE_AMPLITUDES = intArrayOf(0, 255, 0, 255)
    }
}
