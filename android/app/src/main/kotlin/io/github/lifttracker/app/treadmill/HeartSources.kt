// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import com.juul.kable.Advertisement
import com.juul.kable.Peripheral
import com.juul.kable.Scanner
import com.juul.kable.State
import com.juul.kable.characteristicOf
import io.github.lifttracker.core.heartrate.FreshHeartRate
import io.github.lifttracker.core.heartrate.HeartRateMeasurement
import io.github.lifttracker.core.heartrate.strongestStrap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.uuid.Uuid

/** A source of heart rate during a treadmill session. */
fun interface LiveHeartSource {
    /** The reading, or null when there is none younger than 10 s. */
    fun bpm(): Int?
}

/** A device with the standard Heart Rate service, looked for only while wanted. */
interface StrapMonitor : LiveHeartSource {
    /** [treadmillId] is never taken for a strap. */
    fun setWanted(
        wanted: Boolean,
        treadmillId: String?,
    )
}

object NoStrap : StrapMonitor {
    override fun bpm(): Int? = null

    override fun setWanted(
        wanted: Boolean,
        treadmillId: String?,
    ) = Unit
}

/** Use it from the dispatcher of [scope]. */
class KableStrapMonitor(
    private val scope: CoroutineScope,
    private val elapsedMs: () -> Long,
) : StrapMonitor {
    private val fresh = FreshHeartRate()
    private var job: Job? = null
    private var pauseMs = FIRST_PAUSE_MS

    override fun bpm(): Int? = fresh.get(elapsedMs())

    override fun setWanted(
        wanted: Boolean,
        treadmillId: String?,
    ) {
        if (wanted == (job != null)) return
        if (wanted) {
            pauseMs = FIRST_PAUSE_MS
            job = scope.launch { follow(treadmillId) }
        } else {
            job?.cancel()
            job = null
            fresh.clear()
        }
    }

    @Suppress("TooGenericExceptionCaught", "SwallowedException")
    private suspend fun follow(treadmillId: String?) {
        while (true) {
            try {
                find(treadmillId)?.let { read(it) }
            } catch (e: CancellationException) {
                // A connection timeout is a cancellation too; only stop when this job was cancelled.
                currentCoroutineContext().ensureActive()
            } catch (e: Exception) {
                // Bluetooth off, no permission, a lost link: try again after a pause.
            }
            fresh.clear()
            delay(pauseMs)
            pauseMs = (pauseMs * 2).coerceAtMost(LONGEST_PAUSE_MS)
        }
    }

    /** Scans for 3 s and takes the strongest. */
    private suspend fun find(treadmillId: String?): Advertisement? {
        val seen = mutableMapOf<String, Advertisement>()
        val service = Uuid.parse(SERVICE)
        withTimeoutOrNull(SCAN_MS) {
            // The filter also lets the scan run with the screen off.
            Scanner { filters { match { services = listOf(service) } } }
                .advertisements
                .collect { seen[it.identifier.toString()] = it }
        }
        return strongestStrap(seen.mapValues { it.value.rssi }, treadmillId)?.let(seen::get)
    }

    /** Returns when the link drops. */
    private suspend fun read(advertisement: Advertisement) {
        val peripheral = Peripheral(advertisement)
        try {
            withTimeout(CONNECT_TIMEOUT_MS) { peripheral.connect() }
            coroutineScope {
                val values =
                    launch {
                        peripheral
                            .observe(characteristicOf(Uuid.parse(SERVICE), Uuid.parse(MEASUREMENT)))
                            .collect { value ->
                                fresh.set(HeartRateMeasurement.parse(value), elapsedMs())
                                pauseMs = FIRST_PAUSE_MS
                            }
                    }
                peripheral.state.first { it is State.Disconnected }
                values.cancel()
            }
        } finally {
            withContext(NonCancellable) {
                withTimeoutOrNull(DISCONNECT_TIMEOUT_MS) { peripheral.disconnect() }
                peripheral.close()
            }
        }
    }

    private companion object {
        const val SERVICE = "0000180d-0000-1000-8000-00805f9b34fb"
        const val MEASUREMENT = "00002a37-0000-1000-8000-00805f9b34fb"
        const val SCAN_MS = 3_000L
        const val CONNECT_TIMEOUT_MS = 20_000L
        const val DISCONNECT_TIMEOUT_MS = 5_000L
        const val FIRST_PAUSE_MS = 5_000L
        const val LONGEST_PAUSE_MS = 30_000L
    }
}
