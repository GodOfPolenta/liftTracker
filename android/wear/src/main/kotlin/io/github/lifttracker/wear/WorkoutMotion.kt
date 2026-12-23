// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import io.github.lifttracker.core.push.PushMeter
import io.github.lifttracker.core.watch.SetToMeasure
import io.github.lifttracker.core.watch.WatchPush

/**
 * Keeps the acceleration while there is a set whose pushes are to be measured (`docs/push-speed.md`). The
 * sensors do not wake the watch, so a partial wake lock is held meanwhile.
 *
 * Call it from [handler]'s thread.
 */
class WorkoutMotion(
    context: Context,
    private val handler: Handler,
) : SensorEventListener {
    private val meter = PushMeter()
    private val log = MotionLog(CHECK_PERIOD_MS)
    private val sensors = context.getSystemService(SensorManager::class.java)
    private val wakeLock =
        context
            .getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lifttracker:workout-motion")
            .apply { setReferenceCounted(false) }

    private var workout: String? = null
    private var set: SetToMeasure? = null
    private var measuringSince: Long? = null
    private var registered = false

    /** Acceleration and last rotation, for the test mode's file; the rotation stays 0 without a gyroscope. */
    private val sample = DoubleArray(SAMPLE_SIZE)
    private var gyroNs = 0L

    /** Starts or stops measuring for the set to do; calling it again changes nothing. */
    fun update(
        workoutId: String?,
        next: SetToMeasure?,
    ) {
        if (workoutId != workout) {
            // The limit is per workout.
            if (registered) stop()
            workout = workoutId
            measuringSince = null
        }
        // Also a set confirmed on the phone: what came before is not of the next one.
        if (next?.id != set?.id) meter.clear()
        set = next
        log.setToDo(next)
        val wanted = next != null && !expired()
        if (wanted && !registered) start()
        if (!wanted && registered) stop()
    }

    /**
     * The pushes of [setId], confirmed with [reps]; empty when it is not measured or they are not clear. Call
     * it before the next set to do.
     */
    fun confirmed(
        setId: String,
        reps: Int?,
    ): List<WatchPush> {
        if (set?.id != setId) return emptyList()
        // A failure here must not lose the confirmation.
        val found =
            runCatching { reps?.let { measure(setId, it) } }
                .onFailure { Log.w(TAG, "not measured", it) }
                .getOrNull()
        meter.clear()
        return found.orEmpty()
    }

    fun close() {
        update(null, null)
    }

    private fun measure(
        setId: String,
        reps: Int,
    ): List<WatchPush> {
        // Sample times are since boot.
        val bootMs = System.currentTimeMillis() - SystemClock.elapsedRealtimeNanos() / NANOS_PER_MS
        val found =
            meter.pushes(reps).map {
                WatchPush(bootMs + (it.startS * MS_PER_S).toLong(), it.durationS, it.strokeM)
            }
        log.pushes(setId, reps, found.size)
        return found
    }

    /** A workout left open is not measured for ever. */
    private fun expired() = measuringSince?.let { SystemClock.elapsedRealtime() - it >= MAX_MEASURE_MS } == true

    private fun start() {
        val accelerometer = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: return
        sample.fill(0.0)
        gyroNs = 0L
        registered = register(accelerometer)
        log.sensors(if (registered) "on" else "refused")
        if (!registered) return
        // Only for the test mode's file, and measuring goes on without it.
        if (WearTestMode.log != null) sensors.getDefaultSensor(Sensor.TYPE_GYROSCOPE)?.let(::register)
        val since = measuringSince ?: SystemClock.elapsedRealtime().also { measuringSince = it }
        wakeLock.acquire(MAX_MEASURE_MS - (SystemClock.elapsedRealtime() - since))
        handler.postDelayed(checking, CHECK_PERIOD_MS)
    }

    private fun register(sensor: Sensor) =
        runCatching { sensors.registerListener(this, sensor, SAMPLE_PERIOD_US, 0, handler) }.getOrDefault(false)

    private fun stop() {
        handler.removeCallbacks(checking)
        sensors.unregisterListener(this)
        registered = false
        meter.clear()
        log.sensors("off")
        if (wakeLock.isHeld) wakeLock.release()
    }

    private val checking: Runnable =
        object : Runnable {
            override fun run() {
                if (expired()) {
                    stop()
                    return
                }
                log.tick()
                handler.postDelayed(this, CHECK_PERIOD_MS)
            }
        }

    override fun onSensorChanged(event: SensorEvent) {
        // An event may still be queued after unregistering.
        if (!registered) return
        when (event.sensor.type) {
            Sensor.TYPE_GYROSCOPE -> {
                for (axis in 0 until AXES) sample[AXES + axis] = event.values[axis].toDouble()
                gyroNs = event.timestamp
            }
            Sensor.TYPE_ACCELEROMETER -> {
                for (axis in 0 until AXES) sample[axis] = event.values[axis].toDouble()
                log.sample(event.timestamp, gyroNs, sample)
                meter.add(event.timestamp / NANOS_PER_S, sample[0], sample[1], sample[2])
            }
        }
    }

    override fun onAccuracyChanged(
        sensor: Sensor,
        accuracy: Int,
    ) = Unit

    private companion object {
        const val TAG = "lifttracker-motion"
        const val MAX_MEASURE_MS = 4 * 60 * 60 * 1_000L
        const val CHECK_PERIOD_MS = 2_000L
        const val SAMPLE_PERIOD_US = 20_000
        const val AXES = 3
        const val SAMPLE_SIZE = 2 * AXES
        const val MS_PER_S = 1_000
        const val NANOS_PER_S = 1e9
        const val NANOS_PER_MS = 1_000_000L
    }
}
