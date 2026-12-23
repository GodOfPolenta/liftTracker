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
import io.github.lifttracker.core.reps.RepProposer
import io.github.lifttracker.core.reps.SetToCount

/** What was counted for a set; [startedMs] is the start of the first rep (Unix time, ms). */
data class CountedSet(
    val reps: Int,
    val startedMs: Long,
)

/**
 * Counts the reps of the set to do from accelerometer and gyroscope (`docs/rep-counting.md`). The sensors do
 * not wake the watch, so a partial wake lock is held meanwhile.
 *
 * Call it from [handler]'s thread.
 */
class WorkoutMotion(
    context: Context,
    private val handler: Handler,
    private val store: WorkoutStore,
    private val onProposal: (CountedReps?) -> Unit,
) : SensorEventListener {
    private val book = store.loadShapes()
    private val proposer = RepProposer(book = book)
    private val log = MotionLog(COUNT_PERIOD_MS)
    private val sensors = context.getSystemService(SensorManager::class.java)
    private val wakeLock =
        context
            .getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lifttracker:workout-motion")
            .apply { setReferenceCounted(false) }

    private var workout: String? = null
    private var measuringSince: Long? = null
    private var registered = false
    private var gyro: FloatArray? = null
    private var gyroNs = 0L
    private val sample = DoubleArray(SAMPLE_SIZE)

    /** Starts or stops counting for the set to do; calling it again changes nothing. */
    fun update(
        workoutId: String?,
        set: SetToCount?,
    ) {
        if (workoutId != workout) {
            // The limit is per workout.
            if (registered) stop()
            workout = workoutId
            measuringSince = null
        }
        log.setToDo(set)
        proposer.setToDo(set)
        val wanted = set != null && !expired()
        if (wanted && !registered) start()
        if (!wanted && registered) stop()
        publish()
    }

    /**
     * The count of [setId], or null when there is none. Learns its movement when it is confirmed with the
     * [reps] counted. Call it before the next set to do.
     */
    fun confirmed(
        setId: String,
        reps: Int?,
    ): CountedSet? {
        if (proposer.confirmed(setId, reps)) {
            store.saveShapes(book)
            log.learned()
        }
        val count = proposer.proposal?.takeIf { proposer.set?.id == setId } ?: return null
        // Sample times are since boot.
        val agoNanos = SystemClock.elapsedRealtimeNanos() - (count.startS * NANOS_PER_S).toLong()
        return CountedSet(count.reps, System.currentTimeMillis() - agoNanos / NANOS_PER_MS)
    }

    fun close() {
        update(null, null)
    }

    /** A workout left open is not measured for ever. */
    private fun expired() = measuringSince?.let { SystemClock.elapsedRealtime() - it >= MAX_MEASURE_MS } == true

    private fun start() {
        val accelerometer = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: return
        val gyroscope = sensors.getDefaultSensor(Sensor.TYPE_GYROSCOPE) ?: return
        gyro = null
        registered = register(gyroscope) && register(accelerometer)
        log.sensors(if (registered) "on" else "refused")
        if (!registered) {
            sensors.unregisterListener(this)
            return
        }
        val since = measuringSince ?: SystemClock.elapsedRealtime().also { measuringSince = it }
        wakeLock.acquire(MAX_MEASURE_MS - (SystemClock.elapsedRealtime() - since))
        handler.postDelayed(counting, COUNT_PERIOD_MS)
    }

    private fun register(sensor: Sensor) =
        runCatching { sensors.registerListener(this, sensor, SAMPLE_PERIOD_US, 0, handler) }.getOrDefault(false)

    private fun stop() {
        handler.removeCallbacks(counting)
        sensors.unregisterListener(this)
        registered = false
        log.sensors("off")
        if (wakeLock.isHeld) wakeLock.release()
    }

    private val counting: Runnable =
        object : Runnable {
            override fun run() {
                if (expired()) {
                    stop()
                    return
                }
                log.counted(proposer.count())
                publish()
                handler.postDelayed(this, COUNT_PERIOD_MS)
            }
        }

    private fun publish() {
        val set = proposer.set
        val count = proposer.proposal
        onProposal(if (set != null && count != null) CountedReps(set.id, count.reps) else null)
    }

    override fun onSensorChanged(event: SensorEvent) {
        // An event may still be queued after unregistering.
        if (!registered) return
        when (event.sensor.type) {
            Sensor.TYPE_GYROSCOPE -> {
                gyro = event.values.copyOf()
                gyroNs = event.timestamp
            }
            Sensor.TYPE_ACCELEROMETER -> {
                val rotation = gyro ?: return
                for (axis in 0 until AXES) {
                    sample[axis] = event.values[axis].toDouble()
                    sample[AXES + axis] = rotation[axis].toDouble()
                }
                log.sample(event.timestamp, gyroNs, sample)
                proposer.add(event.timestamp / NANOS_PER_S, sample)
            }
        }
    }

    override fun onAccuracyChanged(
        sensor: Sensor,
        accuracy: Int,
    ) = Unit

    private companion object {
        const val MAX_MEASURE_MS = 4 * 60 * 60 * 1_000L
        const val COUNT_PERIOD_MS = 2_000L
        const val SAMPLE_PERIOD_US = 20_000
        const val AXES = 3
        const val SAMPLE_SIZE = 2 * AXES
        const val NANOS_PER_S = 1e9
        const val NANOS_PER_MS = 1_000_000L
    }
}
