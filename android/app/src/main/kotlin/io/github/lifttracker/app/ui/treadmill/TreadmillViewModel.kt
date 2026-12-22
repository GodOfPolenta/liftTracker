// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.treadmill

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.juul.kable.Scanner
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.treadmill.FoundDevice
import io.github.lifttracker.app.treadmill.FoundDevices
import io.github.lifttracker.app.treadmill.KableTreadmillLink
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
    val sessions = container.cardioSync.list

    fun open() {
        container.cardioSync.refresh()
        container.syncCardio()
    }

    @Suppress("TooGenericExceptionCaught", "SwallowedException")
    fun startScan() {
        if (scanJob?.isActive == true) return
        found.clear()
        _scan.value = ScanState(scanning = true)
        scanJob =
            viewModelScope.launch {
                try {
                    Scanner().advertisements.collect { adv ->
                        found.add(adv)
                        _scan.update { it.copy(devices = found.list) }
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
        val advertisement = found.advertisement(device.id) ?: return
        stopScan()
        recording.connect(KableTreadmillLink(advertisement, device.name ?: device.id))
    }

    /** Leaving the screen drops the link unless a session is being recorded. */
    fun leave() {
        stopScan()
        recording.disconnect()
    }

    fun save() {
        recording.save()
        container.cardioSync.refresh()
        container.syncCardio()
    }

    fun delete(id: String) = container.cardioSync.delete(id)
}
