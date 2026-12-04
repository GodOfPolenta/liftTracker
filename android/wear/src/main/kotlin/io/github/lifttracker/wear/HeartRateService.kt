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
import io.github.lifttracker.core.heartrate.HeartRateMeasurement
import java.util.UUID

/**
 * Foreground service that makes the watch a standard Bluetooth heart rate monitor
 * (`docs/ble-protocol.md`, "Watch as a heart rate monitor"): Heart Rate, Battery and Device
 * Information services, fed by `Sensor.TYPE_HEART_RATE`.
 *
 * All state lives on one handler thread: GATT callbacks and sensor events are posted to it.
 * Missing permissions are checked by [HeartRateActivity] before the service starts.
 */
@SuppressLint("MissingPermission")
@Suppress("TooManyFunctions")
class HeartRateService :
    Service(),
    SensorEventListener {
    private lateinit var thread: HandlerThread
    private lateinit var handler: Handler
    private lateinit var sensorManager: SensorManager
    private var server: BluetoothGattServer? = null
    private var wakeLock: PowerManager.WakeLock? = null

    private var measurementChar: BluetoothGattCharacteristic? = null
    private var batteryChar: BluetoothGattCharacteristic? = null
    private val pendingServices = ArrayDeque<BluetoothGattService>()

    private val connected = LinkedHashMap<String, BluetoothDevice>()
    private val subscriptions = mutableMapOf<String, MutableSet<UUID>>()
    private val inFlight = mutableMapOf<String, Long>()

    private var advertising = false
    private var includeName = true
    private var accuracy = SensorManager.SENSOR_STATUS_ACCURACY_MEDIUM
    private var lastBpm = 0
    private var lastReadingAt = 0L
    private var lastBattery = -1

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        sensorManager = getSystemService(SensorManager::class.java)
        thread = HandlerThread("lifttracker-hr").apply { start() }
        handler = Handler(thread.looper)
        startForeground(
            NOTIFICATION_ID,
            notification(),
            ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH or ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE,
        )
        HeartRateStatus.update { HeartRateState(running = true) }
        handler.post { begin() }
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int,
    ): Int = START_STICKY

    override fun onDestroy() {
        handler.post {
            handler.removeCallbacksAndMessages(null)
            sensorManager.unregisterListener(this)
            wakeLock?.takeIf { it.isHeld }?.release()
            wakeLock = null
            stopAdvertising()
            server?.close()
            server = null
            HeartRateStatus.update { HeartRateState() }
        }
        thread.quitSafely()
        super.onDestroy()
    }

    private fun begin() {
        val sensor = sensorManager.getDefaultSensor(Sensor.TYPE_HEART_RATE)
        if (sensor == null) {
            fail(getString(R.string.hr_error_sensor))
            return
        }
        val registered =
            runCatching { sensorManager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL, handler) }
                .getOrDefault(false)
        if (!registered) {
            fail(getString(R.string.hr_error_permission))
            return
        }
        wakeLock =
            getSystemService(PowerManager::class.java)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lifttracker:heartrate")
                .apply { acquire(MAX_RUN_MS) }
        openServer()
    }

    // region Sensor

    override fun onSensorChanged(event: SensorEvent) {
        if (event.sensor.type != Sensor.TYPE_HEART_RATE) return
        val bpm = event.values.firstOrNull()?.toInt() ?: return
        if (bpm <= 0 || accuracy == SensorManager.SENSOR_STATUS_NO_CONTACT) return
        if (event.accuracy == SensorManager.SENSOR_STATUS_NO_CONTACT) return
        lastBpm = bpm
        lastReadingAt = SystemClock.elapsedRealtime()
        HeartRateStatus.update { it.copy(bpm = bpm) }
    }

    override fun onAccuracyChanged(
        sensor: Sensor,
        accuracy: Int,
    ) {
        if (sensor.type == Sensor.TYPE_HEART_RATE) this.accuracy = accuracy
    }

    private fun measurementValue(): ByteArray {
        val age = if (lastReadingAt == 0L) Long.MAX_VALUE else SystemClock.elapsedRealtime() - lastReadingAt
        return HeartRateMeasurement.encode(lastBpm, age)
    }

    // endregion

    // region GATT server

    private fun openServer() {
        val manager = getSystemService(BluetoothManager::class.java)
        val s = manager.openGattServer(this, gattCallback)
        if (s == null) {
            fail(getString(R.string.error_bluetooth))
            return
        }
        server = s
        pendingServices += measurementService()
        pendingServices += batteryService()
        pendingServices += deviceInfoService()
        addNextService()
    }

    private fun addNextService() {
        val next = pendingServices.removeFirstOrNull()
        if (next == null) {
            startAdvertising()
        } else {
            server?.addService(next)
        }
    }

    private fun measurementService(): BluetoothGattService {
        val service = BluetoothGattService(sig(HEART_RATE_SERVICE), BluetoothGattService.SERVICE_TYPE_PRIMARY)
        measurementChar =
            BluetoothGattCharacteristic(sig(HEART_RATE_MEASUREMENT), BluetoothGattCharacteristic.PROPERTY_NOTIFY, 0)
                .apply { addDescriptor(cccd()) }
        service.addCharacteristic(measurementChar)
        service.addCharacteristic(
            BluetoothGattCharacteristic(
                sig(BODY_SENSOR_LOCATION),
                BluetoothGattCharacteristic.PROPERTY_READ,
                BluetoothGattCharacteristic.PERMISSION_READ,
            ),
        )
        return service
    }

    private fun batteryService(): BluetoothGattService {
        val service = BluetoothGattService(sig(BATTERY_SERVICE), BluetoothGattService.SERVICE_TYPE_PRIMARY)
        batteryChar =
            BluetoothGattCharacteristic(
                sig(BATTERY_LEVEL),
                BluetoothGattCharacteristic.PROPERTY_READ or BluetoothGattCharacteristic.PROPERTY_NOTIFY,
                BluetoothGattCharacteristic.PERMISSION_READ,
            ).apply { addDescriptor(cccd()) }
        service.addCharacteristic(batteryChar)
        return service
    }

    private fun deviceInfoService(): BluetoothGattService {
        val service = BluetoothGattService(sig(DEVICE_INFO_SERVICE), BluetoothGattService.SERVICE_TYPE_PRIMARY)
        listOf(MANUFACTURER_NAME, MODEL_NUMBER).forEach {
            service.addCharacteristic(
                BluetoothGattCharacteristic(
                    sig(it),
                    BluetoothGattCharacteristic.PROPERTY_READ,
                    BluetoothGattCharacteristic.PERMISSION_READ,
                ),
            )
        }
        return service
    }

    private fun cccd() =
        BluetoothGattDescriptor(
            sig(CCCD),
            BluetoothGattDescriptor.PERMISSION_READ or BluetoothGattDescriptor.PERMISSION_WRITE,
        )

    private fun characteristicValue(id: UUID): ByteArray =
        when (id) {
            sig(BODY_SENSOR_LOCATION) -> byteArrayOf(BODY_LOCATION_WRIST)
            sig(BATTERY_LEVEL) -> byteArrayOf(batteryPercent().toByte())
            sig(MANUFACTURER_NAME) -> MANUFACTURER.toByteArray()
            sig(MODEL_NUMBER) -> MODEL.toByteArray()
            sig(HEART_RATE_MEASUREMENT) -> measurementValue()
            else -> ByteArray(0)
        }

    private val gattCallback =
        object : BluetoothGattServerCallback() {
            override fun onServiceAdded(
                status: Int,
                service: BluetoothGattService,
            ) {
                handler.post {
                    if (status == BluetoothGatt.GATT_SUCCESS) {
                        addNextService()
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

            override fun onCharacteristicReadRequest(
                device: BluetoothDevice,
                requestId: Int,
                offset: Int,
                characteristic: BluetoothGattCharacteristic,
            ) {
                handler.post { respond(device, requestId, offset, characteristicValue(characteristic.uuid)) }
            }

            override fun onDescriptorReadRequest(
                device: BluetoothDevice,
                requestId: Int,
                offset: Int,
                descriptor: BluetoothGattDescriptor,
            ) {
                handler.post {
                    val on = subscriptions[device.address]?.contains(descriptor.characteristic.uuid) == true
                    val value =
                        if (on) {
                            BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                        } else {
                            BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE
                        }
                    respond(device, requestId, offset, value)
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
                    val set = subscriptions.getOrPut(device.address) { mutableSetOf() }
                    val id = descriptor.characteristic.uuid
                    if (value.any { it.toInt() != 0 }) set += id else set -= id
                    if (responseNeeded) server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, 0, null)
                }
            }

            override fun onNotificationSent(
                device: BluetoothDevice,
                status: Int,
            ) {
                handler.post { inFlight -= device.address }
            }
        }

    private fun respond(
        device: BluetoothDevice,
        requestId: Int,
        offset: Int,
        value: ByteArray,
    ) {
        if (offset > value.size) {
            server?.sendResponse(device, requestId, BluetoothGatt.GATT_INVALID_OFFSET, offset, null)
        } else {
            server?.sendResponse(
                device,
                requestId,
                BluetoothGatt.GATT_SUCCESS,
                offset,
                value.copyOfRange(offset, value.size),
            )
        }
    }

    private fun onConnection(
        device: BluetoothDevice,
        newState: Int,
    ) {
        if (newState == BluetoothProfile.STATE_CONNECTED) {
            if (device.address !in connected && connected.size >= MAX_CENTRALS) {
                server?.cancelConnection(device)
                return
            }
            connected[device.address] = device
            if (connected.size >= MAX_CENTRALS) stopAdvertising()
        } else {
            connected.remove(device.address)
            subscriptions.remove(device.address)
            inFlight.remove(device.address)
            if (connected.size < MAX_CENTRALS && !advertising && server != null) startAdvertising()
        }
        publish()
    }

    private fun notifyAll(
        characteristic: BluetoothGattCharacteristic?,
        value: ByteArray,
    ) {
        if (characteristic == null) return
        connected.values.forEach { device ->
            val address = device.address
            if (subscriptions[address]?.contains(characteristic.uuid) != true) return@forEach
            val now = SystemClock.elapsedRealtime()
            // Skip while the previous notification is pending, unless its callback never came.
            if (inFlight[address]?.let { now - it < IN_FLIGHT_TIMEOUT_MS } == true) return@forEach
            val result = server?.notifyCharacteristicChanged(device, characteristic, false, value)
            if (result == BluetoothGatt.GATT_SUCCESS) inFlight[address] = now
        }
    }

    // endregion

    // region Periodic work

    private val ticker: Runnable =
        object : Runnable {
            override fun run() {
                notifyAll(measurementChar, measurementValue())
                handler.postDelayed(this, NOTIFY_PERIOD_MS)
            }
        }

    private val batteryChecker: Runnable =
        object : Runnable {
            override fun run() {
                val level = batteryPercent()
                if (level != lastBattery) {
                    lastBattery = level
                    notifyAll(batteryChar, byteArrayOf(level.toByte()))
                }
                handler.postDelayed(this, BATTERY_PERIOD_MS)
            }
        }

    private fun startPeriodic() {
        handler.removeCallbacks(ticker)
        handler.removeCallbacks(batteryChecker)
        handler.postDelayed(ticker, NOTIFY_PERIOD_MS)
        handler.post(batteryChecker)
    }

    private fun batteryPercent(): Int =
        getSystemService(BatteryManager::class.java)
            .getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
            .coerceIn(0, MAX_PERCENT)

    // endregion

    // region Advertising

    private val advertiseCallback =
        object : AdvertiseCallback() {
            override fun onStartSuccess(settingsInEffect: AdvertiseSettings) {
                handler.post {
                    advertising = true
                    publish()
                }
            }

            override fun onStartFailure(errorCode: Int) {
                handler.post {
                    when {
                        errorCode == ADVERTISE_FAILED_ALREADY_STARTED -> {
                            advertising = true
                            publish()
                        }

                        errorCode == ADVERTISE_FAILED_DATA_TOO_LARGE && includeName -> {
                            includeName = false
                            startAdvertising()
                        }

                        else -> {
                            advertising = false
                            fail(getString(R.string.error_advertise, errorCode))
                        }
                    }
                }
            }
        }

    private fun startAdvertising() {
        val advertiser = getSystemService(BluetoothManager::class.java).adapter?.bluetoothLeAdvertiser
        if (advertiser == null) {
            fail(getString(R.string.error_advertise_unsupported))
            return
        }
        val advertiseSettings =
            AdvertiseSettings
                .Builder()
                .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
                .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_HIGH)
                .setConnectable(true)
                .setTimeout(0)
                .build()
        val data =
            AdvertiseData
                .Builder()
                .addServiceUuid(ParcelUuid(sig(HEART_RATE_SERVICE)))
                .setIncludeDeviceName(false)
                .build()
        val scanResponse = AdvertiseData.Builder().setIncludeDeviceName(includeName).build()
        advertiser.startAdvertising(advertiseSettings, data, scanResponse, advertiseCallback)
        startPeriodic()
    }

    private fun stopAdvertising() {
        getSystemService(BluetoothManager::class.java)
            .adapter
            ?.bluetoothLeAdvertiser
            ?.stopAdvertising(advertiseCallback)
        advertising = false
        publish()
    }

    // endregion

    // region Status

    private fun publish() {
        HeartRateStatus.update {
            it.copy(
                running = true,
                advertising = advertising,
                connectedCount = connected.size,
                error = if (advertising || connected.isNotEmpty()) null else it.error,
            )
        }
    }

    private fun fail(message: String) {
        HeartRateStatus.update { it.copy(running = true, error = message) }
    }

    private fun notification(): Notification {
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, getString(R.string.hr_channel_name), NotificationManager.IMPORTANCE_LOW),
        )
        val open =
            PendingIntent.getActivity(
                this,
                0,
                Intent(this, HeartRateActivity::class.java),
                PendingIntent.FLAG_IMMUTABLE,
            )
        return Notification
            .Builder(this, CHANNEL_ID)
            .setContentTitle(getString(R.string.hr_app_name))
            .setContentText(getString(R.string.hr_notification_text))
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentIntent(open)
            .setOngoing(true)
            .build()
    }

    // endregion

    companion object {
        fun start(context: Context) = context.startForegroundService(Intent(context, HeartRateService::class.java))

        fun stop(context: Context) = context.stopService(Intent(context, HeartRateService::class.java))

        private fun sig(short: String): UUID = UUID.fromString("0000$short-0000-1000-8000-00805f9b34fb")

        private const val NOTIFICATION_ID = 2
        private const val CHANNEL_ID = "heart_rate"
        private const val MAX_CENTRALS = 2
        private const val NOTIFY_PERIOD_MS = 1_000L
        private const val IN_FLIGHT_TIMEOUT_MS = 3_000L
        private const val BATTERY_PERIOD_MS = 60_000L
        private const val MAX_RUN_MS = 4 * 60 * 60 * 1_000L
        private const val MAX_PERCENT = 100
        private const val BODY_LOCATION_WRIST: Byte = 0x02
        private const val MANUFACTURER = "liftTracker"
        private const val MODEL = "Wear OS HR"

        private const val HEART_RATE_SERVICE = "180d"
        private const val HEART_RATE_MEASUREMENT = "2a37"
        private const val BODY_SENSOR_LOCATION = "2a38"
        private const val BATTERY_SERVICE = "180f"
        private const val BATTERY_LEVEL = "2a19"
        private const val DEVICE_INFO_SERVICE = "180a"
        private const val MANUFACTURER_NAME = "2a29"
        private const val MODEL_NUMBER = "2a24"
        private const val CCCD = "2902"
    }
}
