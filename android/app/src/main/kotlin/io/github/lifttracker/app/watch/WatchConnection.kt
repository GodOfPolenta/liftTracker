// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.watch

import android.bluetooth.le.ScanSettings
import android.os.SystemClock
import android.util.Log
import com.juul.kable.Advertisement
import com.juul.kable.AndroidPeripheral
import com.juul.kable.DiscoveredService
import com.juul.kable.Peripheral
import com.juul.kable.Scanner
import com.juul.kable.State
import com.juul.kable.WriteType
import com.juul.kable.characteristicOf
import com.juul.kable.descriptorOf
import io.github.lifttracker.core.watch.WatchFrameReader
import io.github.lifttracker.core.watch.WatchFrames
import io.github.lifttracker.core.watch.WatchProtocol
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.uuid.Uuid

/** Finds the watch, connects and carries the messages, again after every loss, until [WatchLink] cancels it. */
class WatchConnection(
    private val link: WatchLink,
) {
    private val service = Uuid.parse(WatchProtocol.SERVICE)
    private val snapshotChar = characteristicOf(service, Uuid.parse(WatchProtocol.SNAPSHOT))
    private val eventsChar = characteristicOf(service, Uuid.parse(WatchProtocol.EVENTS))
    private val eventsConfig = descriptorOf(service, Uuid.parse(WatchProtocol.EVENTS), Uuid.parse(WatchProtocol.CCCD))
    private val backoff = Backoff()
    private var searchingSince = SystemClock.elapsedRealtime()

    /** A workout has started: the search is eager again for a while. */
    fun searchAnew() {
        searchingSince = SystemClock.elapsedRealtime()
    }

    suspend fun run() {
        while (true) {
            val blocked = link.blocked()
            if (blocked != null) {
                link.report(blocked)
                delay(backoff.next())
                continue
            }
            link.report(WatchLinkState.SEARCHING)
            attempt()
        }
    }

    /** One scan and, if the watch is found, one connection until it is lost. */
    @Suppress("TooGenericExceptionCaught") // Kable and the Bluetooth stack throw many types.
    private suspend fun attempt() {
        try {
            // A scan that runs out is started again at once: Android downgrades very long ones.
            val found = search() ?: return
            session(found)
        } catch (_: TimeoutCancellationException) {
            // The watch did not answer in time.
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.w(TAG, "watch link", e)
        }
        link.report(WatchLinkState.SEARCHING)
        // Without a workout the time to search may be over: then this is cancelled here.
        link.refresh()
        delay(backoff.next())
    }

    private suspend fun search(): Advertisement? {
        val elapsed = SystemClock.elapsedRealtime() - searchingSince
        val eager = elapsed < EAGER_SCAN_MS
        // A waiting watch advertises only about once a second. Listening all the time catches the first one;
        // listening a quarter of the time can miss many in a row.
        val mode = if (eager) ScanSettings.SCAN_MODE_LOW_LATENCY else ScanSettings.SCAN_MODE_LOW_POWER
        val scanner =
            Scanner {
                filters { match { services = listOf(service) } }
                scanSettings = ScanSettings.Builder().setScanMode(mode).build()
            }
        return withTimeoutOrNull(if (eager) EAGER_SCAN_MS - elapsed else LONGEST_SCAN_MS) {
            scanner.advertisements.first { isWanted(link.rememberedWatch, watchId(it.serviceData(service))) }
        }
    }

    private suspend fun session(found: Advertisement) {
        val peripheral = Peripheral(found) { mtu = WatchProtocol.MTU }
        var events: Job? = null
        try {
            link.connecting = true
            withTimeout(CONNECT_TIMEOUT_MS) { peripheral.connect() }
            val lost = CompletableDeferred<Unit>()
            val subscribed = CompletableDeferred<Unit>()
            events = readEvents(peripheral, subscribed, lost)
            coroutineScope {
                withTimeout(SUBSCRIBE_TIMEOUT_MS) { subscribed.await() }
                link.rememberedWatch = watchId(found.serviceData(service))
                link.report(WatchLinkState.CONNECTED)
                link.connecting = false
                backoff.reset()
                val work =
                    listOf(
                        launch { writeChanges(peripheral) },
                        launch {
                            peripheral.state.first { it is State.Disconnected }
                            lost.complete(Unit)
                        },
                        launch {
                            awaitServiceReplaced(peripheral)
                            lost.complete(Unit)
                        },
                    )
                lost.await()
                work.forEach { it.cancel() }
            }
        } finally {
            link.connecting = false
            link.clearLive()
            // Looking for a watch that was just lost starts eagerly again.
            if (link.state.value == WatchLinkState.CONNECTED) searchingSince = SystemClock.elapsedRealtime()
            events?.cancel()
            withContext(NonCancellable) { release(peripheral) }
        }
    }

    /**
     * Not a child of the session: when it ends, Kable switches the events off with a write that nothing can cancel,
     * and a watch app that was replaced never answers it. The session would wait for ever, and no new one starts.
     * Closing the peripheral ends it.
     */
    @Suppress("TooGenericExceptionCaught") // Kable and the Bluetooth stack throw many types.
    private suspend fun readEvents(
        peripheral: Peripheral,
        subscribed: CompletableDeferred<Unit>,
        lost: CompletableDeferred<Unit>,
    ): Job {
        val reader = WatchFrameReader()
        return CoroutineScope(currentCoroutineContext().minusKey(Job)).launch {
            try {
                peripheral
                    .observe(eventsChar) { subscribed.complete(Unit) }
                    .collect { frame -> reader.accept(frame)?.let(link::receive) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                subscribed.completeExceptionally(e)
                lost.completeExceptionally(e)
            }
        }
    }

    /**
     * An update of the watch app replaces its Bluetooth service while the paired watch stays connected: what was
     * subscribed is gone, and only a new session gets the events again.
     */
    private suspend fun awaitServiceReplaced(peripheral: Peripheral) {
        fun ours(all: List<DiscoveredService>?) = all.orEmpty().filter { it.serviceUuid == service }
        val used = ours(peripheral.services.value)
        peripheral.services.first { ours(it) != used }
    }

    /** One message at a time, each finished; what changed meanwhile is read again after it, latest only. */
    private suspend fun writeChanges(peripheral: Peripheral) {
        var snapshot = 0L
        var routines = 0L
        combine(link.published, link.routines, ::Pair).collect {
            while (true) {
                val next = nextWrite(link.published.value, link.routines.value, snapshot, routines) ?: break
                write(peripheral, next.json)
                if (next.routines) {
                    routines = next.version
                } else {
                    snapshot = next.version
                    link.confirmWritten(next.version)
                }
            }
        }
    }

    private suspend fun write(
        peripheral: Peripheral,
        message: String,
    ) {
        val mtu = (peripheral as? AndroidPeripheral)?.mtu?.value ?: WatchProtocol.DEFAULT_MTU
        WatchFrames.encode(message, WatchProtocol.maxFrame(mtu)).forEach { frame ->
            checkNotNull(
                withTimeoutOrNull(WRITE_TIMEOUT_MS) {
                    peripheral.write(snapshotChar, frame, WriteType.WithResponse)
                },
            ) { "write timed out" }
        }
    }

    private suspend fun release(peripheral: Peripheral) {
        if (peripheral.state.value is State.Connected) {
            // The paired watch stays connected to the phone: without this it would not know we left.
            runCatching {
                withTimeoutOrNull(RELEASE_TIMEOUT_MS) {
                    peripheral.write(eventsConfig, byteArrayOf(0, 0))
                }
            }
        }
        runCatching { withTimeoutOrNull(RELEASE_TIMEOUT_MS) { peripheral.disconnect() } }
        peripheral.close()
    }

    private companion object {
        const val TAG = "WatchConnection"
        const val EAGER_SCAN_MS = 60_000L
        const val LONGEST_SCAN_MS = 10 * 60 * 1_000L
        const val CONNECT_TIMEOUT_MS = 20_000L
        const val SUBSCRIBE_TIMEOUT_MS = 10_000L
        const val WRITE_TIMEOUT_MS = 5_000L
        const val RELEASE_TIMEOUT_MS = 2_000L
    }
}
