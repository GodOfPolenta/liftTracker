// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.treadmill

import android.app.Application
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.juul.kable.Scanner
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.treadmill.BeltEvents
import io.github.lifttracker.app.treadmill.FoundDevice
import io.github.lifttracker.app.treadmill.FoundDevices
import io.github.lifttracker.app.treadmill.KableTreadmillLink
import io.github.lifttracker.app.treadmill.TreadmillPhase
import io.github.lifttracker.app.treadmill.blePermissions
import io.github.lifttracker.core.ftms.MachineKind
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ScanState(
    val scanning: Boolean = false,
    val devices: List<FoundDevice> = emptyList(),
    val failed: Boolean = false,
)

/** The scan of the treadmill screen; connection and recording live in the app container. */
class TreadmillViewModel(
    application: Application,
) : AndroidViewModel(application) {
    private val container = (application as LiftTrackerApplication).container
    private val found = FoundDevices()
    private var scanJob: Job? = null
    private val _scan = MutableStateFlow(ScanState())

    val scan: StateFlow<ScanState> = _scan.asStateFlow()
    val recording = container.treadmill

    /** Knows whether the person ever chose the heart rate range. */
    val memory = container.treadmillMemory
    val units = container.units.system
    val sessions = container.cardioSync.list

    /** The kind the screen was opened for; null for the one used last. */
    private var opened: MachineKind? = null

    /** The machine to connect to as soon as the current scan sees it. */
    private var wanted: String? = null

    /** The kind expected before anything is connected: the one asked for, else a remembered one. */
    fun expectedKind(kind: MachineKind?): MachineKind? {
        val memory = container.treadmillMemory
        return kind ?: memory.lastKind.takeIf { memory.machine(it) != null }
    }

    fun open(kind: MachineKind?) {
        opened = kind
        recording.entered()
        container.cardioSync.refresh()
        container.syncCardio()
        // Without the permission the button asks for it, as usual.
        val idle = recording.state.value.phase == TreadmillPhase.IDLE
        // Before connecting, also the first time: an automation may have to power the treadmill on.
        val treadmill = (kind ?: container.treadmillMemory.lastKind) == MachineKind.TREADMILL
        if (idle && treadmill) container.sendEvent(BeltEvents.OPENED)
        if (idle && remembered() != null && hasPermissions()) startScan()
    }

    private fun remembered() = container.treadmillMemory.run { machine(opened ?: lastKind) }

    private fun hasPermissions() =
        blePermissions().all {
            ContextCompat.checkSelfPermission(getApplication(), it) == PackageManager.PERMISSION_GRANTED
        }

    @Suppress("TooGenericExceptionCaught", "SwallowedException")
    fun startScan() {
        if (scanJob?.isActive == true) return
        wanted = remembered()?.id
        found.clear()
        _scan.value = ScanState(scanning = true)
        scanJob =
            viewModelScope.launch {
                try {
                    Scanner().advertisements.collect { adv ->
                        val (device, _) = found.add(adv)
                        _scan.update { it.copy(devices = found.list) }
                        if (device.id == wanted) connect(device)
                    }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    // Bluetooth off, or many other causes the BLE stack reports.
                    _scan.value = ScanState(failed = true)
                }
            }
    }

    fun stopScan() {
        scanJob?.cancel()
        scanJob = null
        _scan.value = ScanState()
    }

    fun connect(device: FoundDevice) {
        // Only once per scan.
        wanted = null
        val advertisement = found.advertisement(device.id) ?: return
        stopScan()
        recording.connect(KableTreadmillLink(advertisement, device.name ?: device.id))
    }

    /** Leaving the screen drops the link unless a session is being recorded. */
    fun leave() {
        stopScan()
        recording.disconnect()
    }

    /** True when the session fills in a set of the workout. */
    fun save(): Boolean {
        val forWorkout = recording.save()
        container.cardioSync.refresh()
        container.syncCardio()
        return forWorkout
    }

    fun delete(id: String) = container.cardioSync.delete(id)
}
