// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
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
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.BatteryManager
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.ParcelUuid
import android.os.PowerManager
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.VibratorManager
import io.github.lifttracker.core.sensor.Command
import io.github.lifttracker.core.sensor.Counts
import io.github.lifttracker.core.sensor.DataPacket
import io.github.lifttracker.core.sensor.DeviceKind
import io.github.lifttracker.core.sensor.Opcode
import io.github.lifttracker.core.sensor.RawSample
import io.github.lifttracker.core.sensor.ResultCode
import io.github.lifttracker.core.sensor.RoleCode
import io.github.lifttracker.core.sensor.SensorProtocol
import io.github.lifttracker.core.sensor.SensorState
import io.github.lifttracker.core.sensor.SensorStatus
import io.github.lifttracker.core.sensor.timeSyncPayload
import java.util.UUID

/**
 * Foreground service that makes the watch a liftTracker sensor: a BLE peripheral with the
 * protocol of `docs/ble-protocol.md`, streaming accelerometer and gyroscope samples.
 *
 * All state lives on one handler thread: GATT callbacks and sensor events are posted to it.
 * Missing Bluetooth permissions are checked by [MainActivity] before the service starts.
 */
@SuppressLint("MissingPermission")
@Suppress("TooManyFunctions")
class WatchSensorService :
    Service(),
    SensorEventListener {
    private lateinit var thread: HandlerThread
    private lateinit var handler: Handler
    private lateinit var settings: WatchSettings
    private lateinit var sensorManager: SensorManager
    private var server: BluetoothGattServer? = null
    private var dataChar: BluetoothGattCharacteristic? = null
    private var controlChar: BluetoothGattCharacteristic? = null
    private var statusChar: BluetoothGattCharacteristic? = null
    private var wakeLock: PowerManager.WakeLock? = null

    private var central: BluetoothDevice? = null
    private var mtu = DEFAULT_MTU
    private val subscribed = mutableSetOf<UUID>()
    private val outgoing = ArrayDeque<Pair<BluetoothGattCharacteristic, ByteArray>>()
    private var sending = false

    private var streaming = false
    private var sampleIndex = 0L
    private var packetSeq = 0
    private var packetStartIndex = 0L
    private val pending = mutableListOf<RawSample>()
    private var lastGyro: FloatArray? = null
    private var dropped = 0L
    private var samplesSent = 0L

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        settings = WatchSettings(this)
        sensorManager = getSystemService(SensorManager::class.java)
        thread = HandlerThread("lifttracker-sensor").apply { start() }
        handler = Handler(thread.looper)
        startForeground(
            NOTIFICATION_ID,
            notification(),
            ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE,
        )
        handler.post { openServer() }
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int,
    ): Int = START_STICKY

    override fun onDestroy() {
        handler.post {
            stopStreaming()
            stopAdvertising()
            server?.close()
            server = null
            WatchStatus.update { WatchState(name = settings.displayName) }
        }
        thread.quitSafely()
        super.onDestroy()
    }

    // region GATT server

    private fun openServer() {
        val manager = getSystemService(BluetoothManager::class.java)
        val s = manager.openGattServer(this, gattCallback)
        if (s == null) {
            fail(getString(R.string.error_bluetooth))
            return
        }
        server = s
        val service = BluetoothGattService(uuid(SensorProtocol.SERVICE), BluetoothGattService.SERVICE_TYPE_PRIMARY)
        dataChar = characteristic(SensorProtocol.DATA, BluetoothGattCharacteristic.PROPERTY_NOTIFY, 0)
        controlChar =
            characteristic(
                SensorProtocol.CONTROL,
                BluetoothGattCharacteristic.PROPERTY_WRITE or BluetoothGattCharacteristic.PROPERTY_INDICATE,
                BluetoothGattCharacteristic.PERMISSION_WRITE,
            )
        statusChar =
            characteristic(
                SensorProtocol.STATUS,
                BluetoothGattCharacteristic.PROPERTY_READ or BluetoothGattCharacteristic.PROPERTY_NOTIFY,
                BluetoothGattCharacteristic.PERMISSION_READ,
            )
        listOfNotNull(dataChar, controlChar, statusChar).forEach(service::addCharacteristic)
        s.addService(service)
    }

    private fun characteristic(
        id: String,
        properties: Int,
        permissions: Int,
    ) = BluetoothGattCharacteristic(uuid(id), properties, permissions).apply {
        addDescriptor(
            BluetoothGattDescriptor(
                uuid(SensorProtocol.CCCD),
                BluetoothGattDescriptor.PERMISSION_READ or BluetoothGattDescriptor.PERMISSION_WRITE,
            ),
        )
    }

    private val gattCallback =
        object : BluetoothGattServerCallback() {
            override fun onServiceAdded(
                status: Int,
                service: BluetoothGattService,
            ) {
                handler.post {
                    if (status ==
                        BluetoothGatt.GATT_SUCCESS
                    ) {
                        startAdvertising()
                    } else {
                        fail("addService $status")
                    }
                }
            }

            override fun onConnectionStateChange(
                device: BluetoothDevice,
                status: Int,
                newState: Int,
            ) {
                handler.post { onConnection(device, newState) }
            }

            override fun onMtuChanged(
                device: BluetoothDevice,
                newMtu: Int,
            ) {
                handler.post { if (device == central) mtu = newMtu }
            }

            override fun onCharacteristicReadRequest(
                device: BluetoothDevice,
                requestId: Int,
                offset: Int,
                characteristic: BluetoothGattCharacteristic,
            ) {
                handler.post {
                    val value = if (characteristic.uuid == statusChar?.uuid) statusValue() else ByteArray(0)
                    val part = if (offset < value.size) value.copyOfRange(offset, value.size) else ByteArray(0)
                    server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, part)
                }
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
                // Taken here, before queueing, so TIME_SYNC reports when the command arrived.
                val arrivalUs = SystemClock.elapsedRealtimeNanos() / NANOS_PER_MICRO
                handler.post {
                    if (responseNeeded) server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, 0, null)
                    if (device == central && characteristic.uuid == controlChar?.uuid) onCommand(value, arrivalUs)
                }
            }

            override fun onDescriptorReadRequest(
                device: BluetoothDevice,
                requestId: Int,
                offset: Int,
                descriptor: BluetoothGattDescriptor,
            ) {
                handler.post {
                    val value =
                        if (descriptor.characteristic.uuid in subscribed) {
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
                    val id = descriptor.characteristic.uuid
                    if (value.any { it.toInt() != 0 }) subscribed += id else subscribed -= id
                    if (responseNeeded) server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, 0, null)
                }
            }

            override fun onNotificationSent(
                device: BluetoothDevice,
                status: Int,
            ) {
                handler.post {
                    sending = false
                    sendNext()
                }
            }
        }

    private fun onConnection(
        device: BluetoothDevice,
        newState: Int,
    ) {
        if (newState == BluetoothProfile.STATE_CONNECTED) {
            if (central != null && central != device) {
                // One phone at a time (ble-protocol.md, "Watch as a sensor").
                server?.cancelConnection(device)
                return
            }
            central = device
            mtu = DEFAULT_MTU
            stopAdvertising()
            handler.postDelayed(statusTicker, STATUS_PERIOD_MS)
            publish()
        } else if (device == central) {
            central = null
            subscribed.clear()
            outgoing.clear()
            sending = false
            stopStreaming()
            handler.removeCallbacks(statusTicker)
            startAdvertising()
            publish()
        }
    }

    private fun send(
        characteristic: BluetoothGattCharacteristic?,
        value: ByteArray,
    ) {
        if (characteristic == null || central == null || characteristic.uuid !in subscribed) return
        if (characteristic == dataChar && outgoing.count { it.first == dataChar } >= MAX_QUEUED_PACKETS) {
            // The link cannot keep up: drop the oldest data packet and count its samples.
            val oldest = outgoing.indexOfFirst { it.first == dataChar }
            val lost = outgoing.removeAt(oldest)
            dropped += (lost.second[1].toInt() and BYTE_MASK)
        }
        outgoing.addLast(characteristic to value)
        sendNext()
    }

    private fun sendNext() {
        if (sending) return
        val device = central ?: return
        val (characteristic, value) = outgoing.removeFirstOrNull() ?: return
        val confirm = characteristic == controlChar
        val result = server?.notifyCharacteristicChanged(device, characteristic, confirm, value)
        if (result == BluetoothGatt.GATT_SUCCESS) {
            sending = true
            if (characteristic == dataChar) samplesSent += (value[1].toInt() and BYTE_MASK)
        } else {
            // Busy or failed: retry shortly instead of spinning.
            outgoing.addFirst(characteristic to value)
            handler.postDelayed({ sendNext() }, RETRY_MS)
        }
    }

    // endregion

    // region Advertising

    private val advertiseCallback =
        object : AdvertiseCallback() {
            override fun onStartSuccess(settingsInEffect: AdvertiseSettings) {
                handler.post { publish(advertising = true) }
            }

            override fun onStartFailure(errorCode: Int) {
                handler.post { fail(getString(R.string.error_advertise, errorCode)) }
            }
        }

    private fun startAdvertising() {
        val adapter = getSystemService(BluetoothManager::class.java).adapter
        val advertiser = adapter?.bluetoothLeAdvertiser
        if (advertiser == null) {
            fail(getString(R.string.error_advertise_unsupported))
            return
        }
        val advertiseSettings =
            AdvertiseSettings
                .Builder()
                .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
                .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
                .setConnectable(true)
                .setTimeout(0)
                .build()
        val service = ParcelUuid(uuid(SensorProtocol.SERVICE))
        val data =
            AdvertiseData
                .Builder()
                .addServiceUuid(service)
                .setIncludeDeviceName(false)
                .build()
        val scanResponse =
            AdvertiseData
                .Builder()
                .addServiceData(service, settings.hardwareId)
                .setIncludeDeviceName(false)
                .build()
        advertiser.startAdvertising(advertiseSettings, data, scanResponse, advertiseCallback)
    }

    private fun stopAdvertising() {
        getSystemService(BluetoothManager::class.java)
            .adapter
            ?.bluetoothLeAdvertiser
            ?.stopAdvertising(advertiseCallback)
        publish(advertising = false)
    }

    // endregion

    // region Commands

    private fun onCommand(
        value: ByteArray,
        arrivalUs: Long,
    ) {
        val command = Command.decode(value) ?: return
        // A payload shorter than the command needs is an invalid parameter.
        val (result, payload) =
            runCatching { execute(command, arrivalUs) }
                .getOrElse { ResultCode.INVALID_PARAMETER to ByteArray(0) }
        send(controlChar, Command.response(command.opcode, result, payload))
        publish()
    }

    private fun execute(
        command: Command,
        arrivalUs: Long,
    ): Pair<Int, ByteArray> {
        val r = command.reader()
        val none = ByteArray(0)
        return when (command.opcode) {
            Opcode.START_STREAM -> {
                startStreaming()
                ResultCode.OK to none
            }

            Opcode.STOP_STREAM -> {
                stopStreaming()
                ResultCode.OK to none
            }

            Opcode.SET_CONFIG -> {
                setConfig(r.u16(), r.u8(), r.u16(), r.u8(), r.u8()) to none
            }

            Opcode.GET_CONFIG -> {
                ResultCode.OK to configPayload()
            }

            Opcode.CALIBRATE -> {
                ResultCode.OK to ByteArray(CALIBRATION_PAYLOAD_SIZE)
            }

            Opcode.RESET_CALIBRATION -> {
                ResultCode.OK to none
            }

            Opcode.SET_ROLE -> {
                val role = r.u8()
                if (RoleCode.isValid(role)) {
                    settings.role = role
                    ResultCode.OK to none
                } else {
                    ResultCode.INVALID_PARAMETER to none
                }
            }

            Opcode.IDENTIFY -> {
                vibrate(r.u16().toLong())
                ResultCode.OK to none
            }

            Opcode.TIME_SYNC -> {
                ResultCode.OK to timeSyncPayload(r.u32(), arrivalUs)
            }

            Opcode.REBOOT -> {
                stopStreaming()
                ResultCode.OK to none
            }

            else -> {
                ResultCode.UNKNOWN_OPCODE to none
            }
        }
    }

    private fun setConfig(
        rateHz: Int,
        accelRangeG: Int,
        gyroRangeDps: Int,
        @Suppress("UNUSED_PARAMETER") dlpfHz: Int,
        samplesPerPacket: Int,
    ): Int =
        when {
            streaming -> {
                ResultCode.NOT_ALLOWED
            }

            rateHz !in SUPPORTED_RATES -> {
                ResultCode.INVALID_PARAMETER
            }

            accelRangeG != SensorProtocol.ACCEL_RANGE_G -> {
                ResultCode.INVALID_PARAMETER
            }

            gyroRangeDps != SensorProtocol.GYRO_RANGE_DPS -> {
                ResultCode.INVALID_PARAMETER
            }

            samplesPerPacket !in 1..SensorProtocol.MAX_SAMPLES_PER_PACKET -> {
                ResultCode.INVALID_PARAMETER
            }

            else -> {
                settings.rateHz = rateHz
                settings.samplesPerPacket = samplesPerPacket
                ResultCode.OK
            }
        }

    private fun configPayload(): ByteArray =
        byteArrayOf(
            (settings.rateHz and BYTE_MASK).toByte(),
            (settings.rateHz shr BYTE_BITS).toByte(),
            SensorProtocol.ACCEL_RANGE_G.toByte(),
            (SensorProtocol.GYRO_RANGE_DPS and BYTE_MASK).toByte(),
            (SensorProtocol.GYRO_RANGE_DPS shr BYTE_BITS).toByte(),
            0,
            settings.samplesPerPacket.toByte(),
        )

    private fun vibrate(durationMs: Long) {
        val vibrator = getSystemService(VibratorManager::class.java).defaultVibrator
        vibrator.vibrate(
            VibrationEffect.createOneShot(durationMs.coerceIn(1, MAX_VIBRATION_MS), VibrationEffect.DEFAULT_AMPLITUDE),
        )
    }

    // endregion

    // region Sampling

    private fun startStreaming() {
        if (streaming) return
        val accel = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        val gyro = sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE)
        require(accel != null && gyro != null) { "missing sensors" }
        sampleIndex = 0
        packetStartIndex = 0
        pending.clear()
        lastGyro = null
        dropped = 0
        samplesSent = 0
        val periodUs = MICROS_PER_SECOND / settings.rateHz
        sensorManager.registerListener(this, gyro, periodUs, 0, handler)
        sensorManager.registerListener(this, accel, periodUs, 0, handler)
        wakeLock =
            getSystemService(PowerManager::class.java)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lifttracker:stream")
                .apply { acquire(MAX_STREAM_MS) }
        streaming = true
        publish()
        send(statusChar, statusValue())
    }

    private fun stopStreaming() {
        if (!streaming) return
        sensorManager.unregisterListener(this)
        wakeLock?.takeIf { it.isHeld }?.release()
        wakeLock = null
        streaming = false
        pending.clear()
        publish()
        send(statusChar, statusValue())
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (!streaming) return
        when (event.sensor.type) {
            Sensor.TYPE_GYROSCOPE -> lastGyro = event.values.copyOf()
            Sensor.TYPE_ACCELEROMETER -> onAccelerometer(event)
        }
    }

    private fun onAccelerometer(event: SensorEvent) {
        val g = lastGyro ?: return
        val a = event.values
        if (pending.isEmpty()) packetStartIndex = sampleIndex
        pending +=
            RawSample(
                tUs = event.timestamp / NANOS_PER_MICRO,
                ax = Counts.accel(a[0]),
                ay = Counts.accel(a[1]),
                az = Counts.accel(a[2]),
                gx = Counts.gyro(g[0]),
                gy = Counts.gyro(g[1]),
                gz = Counts.gyro(g[2]),
            )
        sampleIndex++
        val perPacket = minOf(settings.samplesPerPacket, DataPacket.samplesForMtu(mtu))
        if (pending.size >= perPacket) {
            val packet = DataPacket(packetSeq, packetStartIndex, pending.toList())
            packetSeq = (packetSeq + 1) and U16_MASK
            pending.clear()
            send(dataChar, packet.encode())
            if (packetSeq % PUBLISH_EVERY_PACKETS == 0) publish()
        }
    }

    override fun onAccuracyChanged(
        sensor: Sensor,
        accuracy: Int,
    ) = Unit

    // endregion

    // region Status

    private val statusTicker: Runnable =
        object : Runnable {
            override fun run() {
                send(statusChar, statusValue())
                handler.postDelayed(this, STATUS_PERIOD_MS)
            }
        }

    private fun statusValue(): ByteArray =
        SensorStatus(
            firmwareVersion = appVersion(),
            hardwareId = settings.hardwareId,
            state = if (streaming) SensorState.STREAMING else SensorState.IDLE,
            role = settings.role,
            batteryMv = batteryMv(),
            flags = CALIBRATED_FLAG,
            fifoOverflows = dropped,
            deviceKind = DeviceKind.WATCH,
        ).encode()

    private fun appVersion(): Triple<Int, Int, Int> {
        val name = packageManager.getPackageInfo(packageName, 0).versionName.orEmpty()
        val parts = name.substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }
        return Triple(parts.getOrElse(0) { 0 }, parts.getOrElse(1) { 0 }, parts.getOrElse(2) { 0 })
    }

    private fun batteryMv(): Int =
        registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            ?.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0)
            ?: 0

    private fun publish(advertising: Boolean? = null) {
        WatchStatus.update {
            it.copy(
                running = true,
                advertising = advertising ?: it.advertising,
                connected = central != null,
                streaming = streaming,
                rateHz = settings.rateHz,
                role = settings.role,
                samplesSent = samplesSent,
                dropped = dropped,
                name = settings.displayName,
                error = if (advertising == true || central != null) null else it.error,
            )
        }
    }

    private fun fail(message: String) {
        WatchStatus.update { it.copy(running = true, error = message, name = settings.displayName) }
    }

    private fun notification(): Notification {
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, getString(R.string.channel_name), NotificationManager.IMPORTANCE_LOW),
        )
        val open =
            PendingIntent.getActivity(
                this,
                0,
                Intent(this, MainActivity::class.java),
                PendingIntent.FLAG_IMMUTABLE,
            )
        return Notification
            .Builder(this, CHANNEL_ID)
            .setContentTitle(getString(R.string.app_name))
            .setContentText(getString(R.string.notification_text))
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentIntent(open)
            .setOngoing(true)
            .build()
    }

    // endregion

    companion object {
        fun start(context: Context) = context.startForegroundService(Intent(context, WatchSensorService::class.java))

        fun stop(context: Context) = context.stopService(Intent(context, WatchSensorService::class.java))

        private fun uuid(value: String): UUID = UUID.fromString(value)

        private const val NOTIFICATION_ID = 1
        private const val CHANNEL_ID = "sensor"
        private const val DEFAULT_MTU = 23
        private const val MAX_QUEUED_PACKETS = 50
        private const val RETRY_MS = 5L
        private const val STATUS_PERIOD_MS = 10_000L
        private const val NANOS_PER_MICRO = 1_000L
        private const val MICROS_PER_SECOND = 1_000_000
        private const val MAX_STREAM_MS = 2 * 60 * 60 * 1_000L
        private const val MAX_VIBRATION_MS = 5_000L
        private const val CALIBRATION_PAYLOAD_SIZE = 12
        private const val CALIBRATED_FLAG = 1
        private const val PUBLISH_EVERY_PACKETS = 10
        private const val BYTE_MASK = 0xFF
        private const val BYTE_BITS = 8
        private const val U16_MASK = 0xFFFF
        private val SUPPORTED_RATES = setOf(50, 100)
    }
}
