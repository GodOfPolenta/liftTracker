// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.sensor

import android.os.SystemClock
import com.juul.kable.AndroidPeripheral
import com.juul.kable.Peripheral
import com.juul.kable.State
import com.juul.kable.WriteType
import com.juul.kable.characteristicOf
import io.github.lifttracker.core.recording.SyncLine
import io.github.lifttracker.core.sensor.LeReader
import io.github.lifttracker.core.sensor.Opcode
import io.github.lifttracker.core.sensor.ResultCode
import io.github.lifttracker.core.sensor.SensorProtocol
import io.github.lifttracker.core.sensor.SensorStatus
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import kotlin.uuid.Uuid

/** Stream configuration as returned by `GET_CONFIG`. */
data class StreamConfig(
    val rateHz: Int,
    val accelRangeG: Int,
    val gyroRangeDps: Int,
    val dlpfHz: Int,
    val samplesPerPacket: Int,
)

/** A command answered with a result other than OK. */
class SensorCommandException(
    opcode: Int,
    val result: Int,
) : IllegalStateException("command 0x%02x failed with result 0x%02x".format(opcode, result))

/**
 * Commands and streams of one connected liftTracker sensor (ESP32 or watch) over Kable,
 * following `docs/ble-protocol.md`. Commands are serialised: one in flight at a time.
 */
@Suppress("TooManyFunctions") // One function per protocol command.
class SensorLink(
    private val peripheral: Peripheral,
    scope: CoroutineScope,
) {
    private val service = Uuid.parse(SensorProtocol.SERVICE)
    private val dataChar = characteristicOf(service, Uuid.parse(SensorProtocol.DATA))
    private val controlChar = characteristicOf(service, Uuid.parse(SensorProtocol.CONTROL))
    private val statusChar = characteristicOf(service, Uuid.parse(SensorProtocol.STATUS))
    private val responses = Channel<ByteArray>(Channel.UNLIMITED)
    private val commandLock = Mutex()
    private var nextToken = 1L
    private val ready = CompletableDeferred<Unit>()

    init {
        scope.launch {
            peripheral.observe(controlChar, onSubscription = { ready.complete(Unit) }).collect { responses.send(it) }
        }
    }

    /** Waits until control indications are enabled, then asks for a fast connection interval. */
    suspend fun awaitReady() {
        withTimeout(READY_TIMEOUT_MS) { ready.await() }
        (peripheral as? AndroidPeripheral)?.requestConnectionPriority(AndroidPeripheral.Priority.High)
    }

    /** `data` notifications with the phone receive time (`elapsedRealtimeNanos`). */
    fun data(onSubscribed: suspend () -> Unit): Flow<Pair<Long, ByteArray>> =
        peripheral.observe(dataChar, onSubscription = onSubscribed).map { SystemClock.elapsedRealtimeNanos() to it }

    fun statusUpdates(): Flow<SensorStatus> = peripheral.observe(statusChar).map { SensorStatus.decode(it) }

    suspend fun readStatus(): SensorStatus = SensorStatus.decode(peripheral.read(statusChar))

    suspend fun getConfig(): StreamConfig {
        val r = LeReader(command(Opcode.GET_CONFIG))
        return StreamConfig(r.u16(), r.u8(), r.u16(), r.u8(), r.u8())
    }

    suspend fun setRole(role: Int) {
        command(Opcode.SET_ROLE, byteArrayOf(role.toByte()))
    }

    suspend fun identify(durationMs: Int) {
        command(Opcode.IDENTIFY, byteArrayOf((durationMs and BYTE_MASK).toByte(), (durationMs shr BYTE_BITS).toByte()))
    }

    suspend fun startStream() {
        command(Opcode.START_STREAM)
    }

    suspend fun stopStream() {
        command(Opcode.STOP_STREAM)
    }

    /** One `TIME_SYNC` round trip (ble-protocol.md, "Time synchronisation"). */
    suspend fun timeSync(): SyncLine {
        val token = nextToken++
        val payload = ByteArray(TOKEN_SIZE) { i -> (token shr (BYTE_BITS * i)).toByte() }
        return commandLock.withLock {
            val t0 = SystemClock.elapsedRealtimeNanos()
            val response = sendLocked(Opcode.TIME_SYNC, payload)
            val t1 = SystemClock.elapsedRealtimeNanos()
            val r = LeReader(response)
            val echoed = r.u32()
            check(echoed == token) { "time sync token mismatch" }
            SyncLine(t0Ns = t0, t1Ns = t1, token = token, sensorTimeUs = r.u64())
        }
    }

    private suspend fun command(
        opcode: Int,
        payload: ByteArray = ByteArray(0),
    ): ByteArray = commandLock.withLock { sendLocked(opcode, payload) }

    private suspend fun sendLocked(
        opcode: Int,
        payload: ByteArray,
    ): ByteArray {
        // Drop late answers to earlier commands that timed out.
        while (responses.tryReceive().isSuccess) Unit
        peripheral.write(controlChar, byteArrayOf(opcode.toByte()) + payload, WriteType.WithResponse)
        val response =
            withTimeout(COMMAND_TIMEOUT_MS) {
                var value: ByteArray
                do {
                    value = responses.receive()
                } while (value.isEmpty() ||
                    (value[0].toInt() and BYTE_MASK) != (opcode or SensorProtocol.RESPONSE_FLAG)
                )
                value
            }
        val result = response.getOrElse(1) { ResultCode.HARDWARE_ERROR.toByte() }.toInt() and BYTE_MASK
        if (result != ResultCode.OK) throw SensorCommandException(opcode, result)
        return response.copyOfRange(RESPONSE_HEADER, response.size)
    }

    suspend fun awaitDisconnect() {
        peripheral.state.first { it is State.Disconnected }
    }

    private companion object {
        const val COMMAND_TIMEOUT_MS = 2_000L
        const val READY_TIMEOUT_MS = 10_000L
        const val TOKEN_SIZE = 4
        const val RESPONSE_HEADER = 2
        const val BYTE_MASK = 0xFF
        const val BYTE_BITS = 8
    }
}
