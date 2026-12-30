// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothGattServer
import android.bluetooth.BluetoothGattServerCallback
import android.bluetooth.BluetoothGattService
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.content.Context
import android.os.Handler
import android.os.ParcelUuid
import io.github.lifttracker.core.watch.Outgoing
import io.github.lifttracker.core.watch.WatchFrameReader
import io.github.lifttracker.core.watch.WatchOutbox
import io.github.lifttracker.core.watch.WatchProtocol
import java.util.UUID

/**
 * The workout service of `docs/watch-protocol.md`. The central is the device subscribed to `events`: the
 * paired phone is always connected to the watch, so a connection alone means nothing.
 *
 * Call it from [handler]'s thread; the listener is called there too.
 */
@SuppressLint("MissingPermission")
@Suppress("TooManyFunctions")
class WorkoutGattServer(
    private val context: Context,
    private val handler: Handler,
    private val watchId: ByteArray,
    private val listener: Listener,
) {
    interface Listener {
        fun onSnapshot(json: String)

        /** A phone subscribed, or the subscribed one left. */
        fun onSubscriber(subscribed: Boolean)

        fun onError(message: String)
    }

    private val manager = context.getSystemService(BluetoothManager::class.java)
    private var server: BluetoothGattServer? = null
    private var eventsChar: BluetoothGattCharacteristic? = null
    private var central: BluetoothDevice? = null
    private val mtus = mutableMapOf<String, Int>()
    private val readers = mutableMapOf<String, WatchFrameReader>()
    private val outbox = WatchOutbox()
    private var sending = false
    private var failures = 0

    val subscribed: Boolean get() = central != null

    /** Advertises less often, while only waiting for the phone. */
    var lowPower = false
        set(value) {
            if (value == field) return
            field = value
            startAdvertising()
        }

    fun open() {
        // Without the permission the service still keeps a workout started here, only the phone is not heard.
        if (server != null || !nearbyDevicesAllowed(context) || manager.adapter?.isEnabled != true) return
        val opened = manager.openGattServer(context, callback)
        if (opened == null) {
            listener.onError(context.getString(R.string.error_bluetooth))
            return
        }
        server = opened
        opened.addService(service())
    }

    fun close() {
        stopAdvertising()
        server?.close()
        server = null
        mtus.clear()
        readers.clear()
        forgetCentral()
    }

    /** Sends [message] to the phone after the one on its way, replacing a waiting one of the same [kind]. */
    fun send(
        kind: Outgoing,
        message: String,
    ) {
        if (central == null) return
        outbox.put(kind, message)
        sendNext()
    }

    private fun sendNext() {
        if (sending) return
        val device = central ?: return
        val characteristic = eventsChar ?: return
        val mtu = mtus[device.address] ?: WatchProtocol.DEFAULT_MTU
        val frame = outbox.frame(WatchProtocol.maxFrame(mtu)) ?: return
        handler.removeCallbacks(retry)
        val result = server?.notifyCharacteristicChanged(device, characteristic, false, frame)
        if (result == BluetoothGatt.GATT_SUCCESS) {
            outbox.sent()
            failures = 0
            sending = true
            handler.postDelayed(stuck, SENT_TIMEOUT_MS)
        } else {
            // Slower each time: a link that stays broken must not keep the watch busy.
            handler.postDelayed(retry, (RETRY_MS shl failures).coerceAtMost(LONGEST_RETRY_MS))
            if (RETRY_MS shl failures < LONGEST_RETRY_MS) failures++
        }
    }

    private val retry = Runnable { sendNext() }

    /** The callback never came: go on. */
    private val stuck =
        Runnable {
            sending = false
            sendNext()
        }

    private fun forgetCentral() {
        central = null
        outbox.clear()
        sending = false
        failures = 0
        handler.removeCallbacks(retry)
        handler.removeCallbacks(stuck)
    }

    private fun service(): BluetoothGattService {
        val service = BluetoothGattService(SERVICE, BluetoothGattService.SERVICE_TYPE_PRIMARY)
        service.addCharacteristic(
            BluetoothGattCharacteristic(
                UUID.fromString(WatchProtocol.SNAPSHOT),
                BluetoothGattCharacteristic.PROPERTY_WRITE,
                BluetoothGattCharacteristic.PERMISSION_WRITE,
            ),
        )
        val events =
            BluetoothGattCharacteristic(
                UUID.fromString(WatchProtocol.EVENTS),
                BluetoothGattCharacteristic.PROPERTY_NOTIFY,
                0,
            )
        events.addDescriptor(
            BluetoothGattDescriptor(
                UUID.fromString(WatchProtocol.CCCD),
                BluetoothGattDescriptor.PERMISSION_READ or BluetoothGattDescriptor.PERMISSION_WRITE,
            ),
        )
        service.addCharacteristic(events)
        eventsChar = events
        return service
    }

    private fun onSubscription(
        device: BluetoothDevice,
        enabled: Boolean,
    ) {
        if (enabled) {
            forgetCentral()
            central = device
            // Still found while connected: a phone whose app died is not seen to leave, because the system
            // keeps its own connection to the paired watch.
            startAdvertising()
            listener.onSubscriber(true)
        } else if (device == central) {
            forgetCentral()
            listener.onSubscriber(false)
        }
    }

    private fun onDisconnected(device: BluetoothDevice) {
        mtus.remove(device.address)
        readers.remove(device.address)
        if (device == central) {
            forgetCentral()
            listener.onSubscriber(false)
        }
        // A connection through the advertisement may end it without telling.
        startAdvertising()
    }

    private val callback =
        object : BluetoothGattServerCallback() {
            override fun onServiceAdded(
                status: Int,
                service: BluetoothGattService,
            ) {
                handler.post {
                    if (status == BluetoothGatt.GATT_SUCCESS) {
                        startAdvertising()
                    } else {
                        listener.onError(context.getString(R.string.error_bluetooth))
                    }
                }
            }

            override fun onConnectionStateChange(
                device: BluetoothDevice,
                status: Int,
                newState: Int,
            ) {
                if (newState != BluetoothProfile.STATE_DISCONNECTED) return
                handler.post { onDisconnected(device) }
            }

            override fun onMtuChanged(
                device: BluetoothDevice,
                mtu: Int,
            ) {
                handler.post { mtus[device.address] = mtu }
            }

            override fun onCharacteristicWriteRequest(
                device: BluetoothDevice,
                requestId: Int,
                characteristic: BluetoothGattCharacteristic,
                preparedWrite: Boolean,
                responseNeeded: Boolean,
                offset: Int,
                value: ByteArray,
            ) {
                handler.post {
                    // Long writes are not part of the protocol: every frame fits in one packet.
                    val accepted = !preparedWrite && offset == 0
                    if (responseNeeded) respond(device, requestId, accepted)
                    if (!accepted) return@post
                    val reader = readers.getOrPut(device.address) { WatchFrameReader() }
                    reader.accept(value)?.let(listener::onSnapshot)
                }
            }

            override fun onExecuteWrite(
                device: BluetoothDevice,
                requestId: Int,
                execute: Boolean,
            ) {
                handler.post { respond(device, requestId, false) }
            }

            override fun onDescriptorReadRequest(
                device: BluetoothDevice,
                requestId: Int,
                offset: Int,
                descriptor: BluetoothGattDescriptor,
            ) {
                handler.post {
                    val value =
                        if (device == central) {
                            BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                        } else {
                            BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE
                        }
                    server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, 0, value)
                }
            }

            override fun onDescriptorWriteRequest(
                device: BluetoothDevice,
                requestId: Int,
                descriptor: BluetoothGattDescriptor,
                preparedWrite: Boolean,
                responseNeeded: Boolean,
                offset: Int,
                value: ByteArray,
            ) {
                handler.post {
                    val accepted = !preparedWrite && offset == 0
                    if (responseNeeded) respond(device, requestId, accepted)
                    if (accepted) onSubscription(device, value.any { it.toInt() != 0 })
                }
            }

            override fun onNotificationSent(
                device: BluetoothDevice,
                status: Int,
            ) {
                handler.post {
                    if (device != central) return@post
                    handler.removeCallbacks(stuck)
                    sending = false
                    sendNext()
                }
            }
        }

    private fun respond(
        device: BluetoothDevice,
        requestId: Int,
        accepted: Boolean,
    ) {
        val status = if (accepted) BluetoothGatt.GATT_SUCCESS else BluetoothGatt.GATT_REQUEST_NOT_SUPPORTED
        server?.sendResponse(device, requestId, status, 0, null)
    }

    private val advertiseCallback =
        object : AdvertiseCallback() {
            override fun onStartFailure(errorCode: Int) {
                if (errorCode == ADVERTISE_FAILED_ALREADY_STARTED) return
                handler.post { listener.onError(context.getString(R.string.error_advertise, errorCode)) }
            }
        }

    private fun startAdvertising() {
        if (server == null) return
        val advertiser = manager.adapter?.bluetoothLeAdvertiser
        if (advertiser == null) {
            listener.onError(context.getString(R.string.error_advertise_unsupported))
            return
        }
        advertiser.stopAdvertising(advertiseCallback)
        val settings =
            AdvertiseSettings
                .Builder()
                .setAdvertiseMode(
                    if (lowPower) {
                        AdvertiseSettings.ADVERTISE_MODE_LOW_POWER
                    } else {
                        AdvertiseSettings.ADVERTISE_MODE_BALANCED
                    },
                ).setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
                .setConnectable(true)
                .setTimeout(0)
                .build()
        val uuid = ParcelUuid(SERVICE)
        val data =
            AdvertiseData
                .Builder()
                .addServiceUuid(uuid)
                .setIncludeDeviceName(false)
                .build()
        val scanResponse =
            AdvertiseData
                .Builder()
                .addServiceData(uuid, watchId)
                .setIncludeDeviceName(false)
                .build()
        advertiser.startAdvertising(settings, data, scanResponse, advertiseCallback)
    }

    private fun stopAdvertising() {
        manager.adapter?.bluetoothLeAdvertiser?.stopAdvertising(advertiseCallback)
    }

    private companion object {
        val SERVICE: UUID = UUID.fromString(WatchProtocol.SERVICE)
        const val RETRY_MS = 50L
        const val LONGEST_RETRY_MS = 1_000L
        const val SENT_TIMEOUT_MS = 3_000L
    }
}
