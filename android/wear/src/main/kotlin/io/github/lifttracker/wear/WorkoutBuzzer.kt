// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.content.Context
import android.media.AudioTrack
import android.os.Handler
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibratorManager
import io.github.lifttracker.core.sound.RestBeep
import io.github.lifttracker.core.watch.WatchWorkout
import kotlin.math.abs

/**
 * The vibrations of a workout. The end of a rest, and the start and goal of a timed set, are signalled with the
 * screen off too: a partial wake lock is held until then only, with a timeout. The end of a rest also beeps when
 * asked to, with its own wake lock for the length of the sound. Call it from [handler]'s thread.
 */
@Suppress("TooManyFunctions") // Rests and timed sets share the vibrator.
class WorkoutBuzzer(
    context: Context,
    private val handler: Handler,
    /** Called when a rest ends or a timed set signals. */
    private val onSignal: () -> Unit,
) {
    private val vibrator = context.getSystemService(VibratorManager::class.java).defaultVibrator
    private val power = context.getSystemService(PowerManager::class.java)
    private val wakeLock = partialWakeLock("liftTracker:rest")
    private val timerWakeLock = partialWakeLock("liftTracker:timer")

    private val beepWakeLock = partialWakeLock("liftTracker:beep")

    private var scheduled: Long? = null
    private var beeps = false
    private var track: AudioTrack? = null
    private val beepDone = Runnable { stopBeep() }
    private var signalled = 0L

    /** The running time: its start, its goal, and whether it is of a cardio set. */
    private var timer: Triple<Long, Int?, Boolean>? = null
    private var timerSignalled = 0L

    private val restOver =
        Runnable {
            val end = scheduled ?: return@Runnable
            signal(end)
            release()
            onSignal()
        }

    private val timerDue =
        object : Runnable {
            var atMs = 0L

            override fun run() {
                signalTimer(atMs)
                armTimer()
                onSignal()
            }
        }

    /** [beep] is read when the rest ends: changing it during a rest signals nothing again. */
    fun schedule(
        endMs: Long?,
        beep: Boolean,
    ) {
        beeps = beep
        if (endMs == scheduled) return
        cancelRest()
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

    /**
     * The time of a timed or cardio set; null [startedMs] when none runs. The same times again change nothing.
     * A cardio one signals only its goal, not its start.
     */
    fun time(
        startedMs: Long?,
        goalS: Int?,
        cardio: Boolean,
    ) {
        val next = startedMs?.let { Triple(it, goalS, cardio) }
        if (next == timer) return
        cancelTimer()
        timer = next
        armTimer()
    }

    private fun armTimer() {
        val (startedMs, goalS, cardio) = timer ?: return
        val now = System.currentTimeMillis()
        WatchWorkout.signalTimes(startedMs, goalS, !cardio).lastOrNull { it <= now }?.let(::signalTimer)
        val next = WatchWorkout.nextSignalMs(startedMs, goalS, now, !cardio)
        // A walk can be far longer than a rest or a hold.
        if (next == null || next - now > if (cardio) MAX_CARDIO_MS else MAX_REST_MS) {
            if (timerWakeLock.isHeld) timerWakeLock.release()
            return
        }
        timerWakeLock.acquire(next - now + WAKE_MARGIN_MS)
        timerDue.atMs = next
        handler.removeCallbacks(timerDue)
        handler.postDelayed(timerDue, next - now)
    }

    /**
     * Not for a time long past, and each only once: unlike a rest end, the goal of a short hold can be within
     * seconds of its start.
     */
    private fun signalTimer(atMs: Long) {
        if (System.currentTimeMillis() - atMs > LATE_LIMIT_MS || atMs < timerSignalled + SAME_SIGNAL_MS) return
        timerSignalled = atMs
        pulse()
    }

    fun cancel() {
        cancelRest()
        cancelTimer()
        stopBeep()
    }

    private fun cancelRest() {
        handler.removeCallbacks(restOver)
        scheduled = null
        release()
    }

    private fun cancelTimer() {
        handler.removeCallbacks(timerDue)
        timer = null
        if (timerWakeLock.isHeld) timerWakeLock.release()
    }

    /** The distance goal of a cardio set is reached. */
    fun goal() = pulse()

    /** A set was confirmed. */
    fun tick() = vibrate(VibrationEffect.createOneShot(TICK_MS, VibrationEffect.DEFAULT_AMPLITUDE))

    /** The watch opened a workout by itself. */
    fun opened() = vibrate(VibrationEffect.createOneShot(OPENED_MS, VibrationEffect.DEFAULT_AMPLITUDE))

    private fun signal(endMs: Long) {
        // Not for a rest that ended a while ago, and only once when the phone moves the end a little.
        if (System.currentTimeMillis() - endMs > LATE_LIMIT_MS || abs(endMs - signalled) < LATE_LIMIT_MS) return
        signalled = endMs
        pulse()
        if (beeps) beep()
    }

    private fun beep() {
        stopBeep()
        track = playRestBeep() ?: return
        // The rest's lock is released at once: without this one the watch could sleep in the middle of the sound.
        beepWakeLock.acquire(RestBeep.DURATION_MS + WAKE_MARGIN_MS)
        handler.postDelayed(beepDone, RestBeep.DURATION_MS + BEEP_TAIL_MS)
    }

    private fun stopBeep() {
        handler.removeCallbacks(beepDone)
        track?.release()
        track = null
        if (beepWakeLock.isHeld) beepWakeLock.release()
    }

    private fun pulse() = vibrate(VibrationEffect.createWaveform(PULSE_TIMINGS, PULSE_AMPLITUDES, -1))

    private fun partialWakeLock(tag: String) =
        power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, tag).apply { setReferenceCounted(false) }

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
        const val SAME_SIGNAL_MS = 1_000L
        const val WAKE_MARGIN_MS = 2_000L
        const val MAX_REST_MS = 30 * 60 * 1_000L

        /** As long as the heart rate is measured at most. */
        const val MAX_CARDIO_MS = 4 * 60 * 60 * 1_000L
        const val BEEP_TAIL_MS = 500L
        val PULSE_TIMINGS = longArrayOf(0, 400, 200, 400)
        val PULSE_AMPLITUDES = intArrayOf(0, 255, 0, 255)
    }
}
