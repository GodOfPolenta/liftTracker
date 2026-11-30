// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.sensors

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.sensor.FoundSensor
import io.github.lifttracker.app.sensor.SavedRecording
import io.github.lifttracker.app.sensor.SessionState
import kotlinx.coroutines.flow.StateFlow

/** Thin wrapper: the session lives in the app-scoped `SensorSessionController`. */
@Suppress("TooManyFunctions")
class SensorSessionViewModel(
    application: Application,
) : AndroidViewModel(application) {
    private val controller = (application as LiftTrackerApplication).container.sensorSession

    val state: StateFlow<SessionState> = controller.state

    fun startScan() = controller.startScan()

    fun stopScan() = controller.stopScan()

    fun connect(sensor: FoundSensor) = controller.connect(sensor)

    fun disconnect() = controller.disconnect()

    fun setRole(role: Int) = controller.setRole(role)

    fun identify() = controller.identify()

    fun setExercise(name: String) = controller.setExercise(name)

    fun startRecording() {
        controller.startRecording()
    }

    fun toggleSet() = controller.toggleSet()

    fun stopRecording() {
        controller.stopRecording()
    }

    fun deleteRecording(recording: SavedRecording) = controller.deleteRecording(recording)

    override fun onCleared() {
        // Scanning is only useful while the screen is open; the connection and recording stay.
        controller.stopScan()
    }
}
