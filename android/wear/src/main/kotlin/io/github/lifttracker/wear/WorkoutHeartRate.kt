// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.PowerManager
import android.os.SystemClock
import io.github.lifttracker.core.watch.HeartEntry
import io.github.lifttracker.core.watch.HeartSample
import io.github.lifttracker.core.watch.HeartSampler
import io.github.lifttracker.core.watch.LiveReading
import io.github.lifttracker.core.watch.WatchLive
import io.github.lifttracker.core.watch.readingAgeMs
import kotlinx.serialization.json.put
import kotlin.math.roundToInt

/** A heart rate just read; [atElapsedMs] is `elapsedRealtime`. */
data class HeartReading(
    val bpm: Int,
    val atElapsedMs: Long,
)

/**
 * Measures the heart rate while a workout is in progress and keeps the samples until they are acknowledged
 * (`docs/watch-protocol.md`). A partial wake lock is held meanwhile, since not every watch has a sensor that wakes it.
 *
 * Call it from [handler]'s thread.
 */
@Suppress("TooManyFunctions")
class WorkoutHeartRate(
    private val context: Context,
    private val handler: Handler,
    private val onReading: (HeartReading?) -> Unit,
    /** Since when (`elapsedRealtime`) the sensor is registered; null when it is not. */
    private val onMeasuring: (Long?) -> Unit,
) : SensorEventListener {
    private val store = HeartStore(context)
    private var buffer = store.load()
    private val sampler = HeartSampler(buffer.lastTime)
    private val sensors = context.getSystemService(SensorManager::class.java)
    private val wakeLock =
        context
            .getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lifttracker:workout-heart")
            .apply { setReferenceCounted(false) }

    /** Whether the service is in the foreground with the `health` type. */
    var allowed = false
        set(value) {
            if (value != field) logSensor(if (value) "allowed" else "not_allowed")
            field = value
        }

    private var workout: String? = null
    private var measuringSince: Long? = null
    private var registered = false
    private var registeredAt = 0L
    private var accuracy = SensorManager.SENSOR_STATUS_ACCURACY_MEDIUM
    private var latest: LiveReading? = null
    private var latestAt = 0L

    /** Starts or stops measuring for the workout in progress; calling it again changes nothing. */
    fun update(workoutId: String?) {
        if (workoutId != workout) {
            // Ends the old one's last window and its limit; measuring starts again below.
            if (registered) stop()
            workout = workoutId
            measuringSince = null
        }
        val wanted = workoutId != null && allowed && permitted() && !expired()
        if (wanted && !registered) start()
        if (!wanted && registered) stop()
    }

    /** Closes a window that is over. */
    fun tick() = keep(sampler.flush(System.currentTimeMillis()))

    /** The next heart rate message, or null. */
    fun message(watch: String): String? = buffer.message(watch)

    /** The live message, or null when not measuring or without a fresh reading. */
    fun liveMessage(watch: String): String? =
        latest
            ?.takeIf { registered && SystemClock.elapsedRealtime() - latestAt < HEART_FRESH_MS }
            ?.let { WatchLive.message(watch, it) }

    /** Drops what is acknowledged; true when that was only a part, so the rest is to be sent. */
    fun acknowledge(time: Long?): Boolean {
        val left = buffer.acknowledge(time)
        if (left == buffer) return false
        val dropped = left.entries.size < buffer.entries.size
        buffer = left
        store.save(left)
        return dropped && left.entries.isNotEmpty()
    }

    fun close() {
        if (registered) stop()
        if (wakeLock.isHeld) wakeLock.release()
    }

    private fun permitted() = context.checkSelfPermission(heartRatePermission) == PackageManager.PERMISSION_GRANTED

    /** A workout left open is not measured for ever. */
    private fun expired() = measuringSince?.let { SystemClock.elapsedRealtime() - it >= MAX_MEASURE_MS } == true

    private fun start() {
        val sensor =
            sensors.getDefaultSensor(Sensor.TYPE_HEART_RATE, true)
                ?: sensors.getDefaultSensor(Sensor.TYPE_HEART_RATE)
                ?: return
        accuracy = SensorManager.SENSOR_STATUS_ACCURACY_MEDIUM
        registeredAt = SystemClock.elapsedRealtime()
        registered =
            runCatching { sensors.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL, handler) }
                .getOrDefault(false)
        logSensor(if (registered) "on" else "refused", sensor.isWakeUpSensor)
        if (!registered) return
        onMeasuring(registeredAt)
        val since = measuringSince ?: SystemClock.elapsedRealtime().also { measuringSince = it }
        wakeLock.acquire(MAX_MEASURE_MS - (SystemClock.elapsedRealtime() - since))
    }

    private fun stop() {
        sensors.unregisterListener(this)
        registered = false
        logSensor("off")
        keep(sampler.finish())
        latest = null
        onReading(null)
        onMeasuring(null)
        // Replaces the long timeout: a moment more, to send the last samples.
        wakeLock.acquire(AFTER_MS)
    }

    /** Stores a sample before it can be sent. */
    private fun keep(sample: HeartSample?) {
        val id = workout
        if (sample == null || id == null) return
        val next = buffer.add(id, sample)
        if (next == buffer) return
        buffer = next
        if (!store.append(HeartEntry(id, sample))) store.save(next)
    }

    override fun onSensorChanged(event: SensorEvent) {
        // An event may still be queued after unregistering.
        if (!registered || event.sensor.type != Sensor.TYPE_HEART_RATE) return
        val bpm = event.values.firstOrNull() ?: return
        val noContact =
            accuracy == SensorManager.SENSOR_STATUS_NO_CONTACT ||
                event.accuracy == SensorManager.SENSOR_STATUS_NO_CONTACT
        val kept = bpm > 0 && !noContact
        WearTestMode.log?.event("heart") {
            put("at_ns", event.timestamp)
            put("bpm", bpm)
            put("accuracy", event.accuracy)
            put("status", accuracy)
            put("kept", kept)
        }
        if (!kept) return
        val age = readingAgeMs(event.timestamp, SystemClock.elapsedRealtimeNanos())
        // The last value of before, which the system may hand out on registering.
        if (SystemClock.elapsedRealtime() - age < registeredAt) return
        val measuredAt = System.currentTimeMillis() - age
        val reading = LiveReading(bpm.roundToInt(), measuredAt)
        latest = reading
        latestAt = SystemClock.elapsedRealtime() - age
        keep(sampler.add(measuredAt, bpm.toDouble()))
        onReading(HeartReading(reading.bpm, latestAt))
    }

    override fun onAccuracyChanged(
        sensor: Sensor,
        accuracy: Int,
    ) {
        if (sensor.type == Sensor.TYPE_HEART_RATE) this.accuracy = accuracy
    }

    private fun logSensor(
        state: String,
        wakeUp: Boolean? = null,
    ) {
        WearTestMode.log?.event("heart_sensor") {
            put("state", state)
            put("wake_up", wakeUp)
        }
    }

    private companion object {
        const val MAX_MEASURE_MS = 4 * 60 * 60 * 1_000L
        const val AFTER_MS = 15_000L
    }
}
