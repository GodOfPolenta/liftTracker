// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import android.Manifest
import android.os.Build
import com.juul.kable.Advertisement
import com.juul.kable.Peripheral
import com.juul.kable.characteristicOf
import io.github.lifttracker.core.ftms.Ftms
import io.github.lifttracker.core.ftms.FtmsDataCharacteristic
import io.github.lifttracker.core.ftms.MachineKind
import kotlinx.coroutines.flow.Flow
import kotlin.uuid.Uuid

// Bluetooth code shared by the treadmill recorder and the treadmill probe.

data class FoundDevice(
    val id: String,
    val name: String?,
    val rssi: Int,
    val advertisesFtms: Boolean,
    /** A cycling power or cycling speed and cadence sensor. */
    val advertisesSensor: Boolean = false,
    /** The kind a fitness machine advertises. */
    val kind: MachineKind? = null,
) {
    val isMachine get() = advertisesFtms || advertisesSensor
}

fun blePermissions(): Array<String> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
    } else {
        arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
    }

/** The devices seen by one scan: named ones and cardio machines, the latter first. */
class FoundDevices {
    private val advertisements = mutableMapOf<String, Advertisement>()
    var list: List<FoundDevice> = emptyList()
        private set

    fun clear() {
        advertisements.clear()
        list = emptyList()
    }

    fun advertisement(id: String): Advertisement? = advertisements[id]

    /** Adds or refreshes a device; returns it and whether it was not seen before. */
    fun add(adv: Advertisement): Pair<FoundDevice, Boolean> {
        val id = adv.identifier.toString()
        val ftms = Uuid.parse(Ftms.SERVICE)
        val device =
            FoundDevice(
                id = id,
                name = adv.name ?: adv.peripheralName,
                rssi = adv.rssi,
                advertisesFtms = ftms in adv.uuids,
                advertisesSensor =
                    Uuid.parse(Ftms.CYCLING_POWER_SERVICE) in adv.uuids ||
                        Uuid.parse(Ftms.CYCLING_SPEED_CADENCE_SERVICE) in adv.uuids,
                kind = FtmsDataCharacteristic.advertisedKinds(adv.serviceData(ftms)).firstOrNull(),
            )
        val isNew = advertisements.put(id, adv) == null
        list =
            (list.filterNot { it.id == id } + device)
                .filter { it.name != null || it.isMachine }
                .sortedWith(compareByDescending<FoundDevice> { it.isMachine }.thenByDescending { it.rssi })
        return device to isNew
    }
}

/** Raw Treadmill Data notifications of a connected machine. */
fun Peripheral.treadmillData(): Flow<ByteArray> =
    observe(characteristicOf(Uuid.parse(Ftms.SERVICE), Uuid.parse(Ftms.TREADMILL_DATA)))
