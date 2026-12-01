// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.sensors

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.sensor.FoundSensor
import io.github.lifttracker.app.sensor.SavedRecording
import io.github.lifttracker.app.sensor.SessionState
import io.github.lifttracker.app.sync.RecordingUploadWorker
import io.github.lifttracker.app.sync.SyncSnapshot
import io.github.lifttracker.core.sync.RecordingUploadState
import io.github.lifttracker.core.sync.UploadError
import io.github.lifttracker.core.sync.UploadRules
import kotlinx.coroutines.flow.StateFlow

/** Thin wrapper: the session lives in the app-scoped `SensorSessionController`. */
@Suppress("TooManyFunctions")
class SensorSessionViewModel(
    application: Application,
) : AndroidViewModel(application) {
    private val controller = (application as LiftTrackerApplication).container.sensorSession

    private val sync = (application as LiftTrackerApplication).container.sync

    val state: StateFlow<SessionState> = controller.state

    /** Server settings and per-recording upload state. */
    val uploads: StateFlow<SyncSnapshot> = sync.snapshot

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

    fun send(recording: SavedRecording) {
        val id = recording.id ?: return
        if (sync.config != null) RecordingUploadWorker.enqueue(getApplication(), id, recording.file)
    }

    /** Queues every recording that is not on the server yet, or whose last attempt failed. */
    fun sendAllNotSent() {
        val snapshot = sync.snapshot.value
        state.value.recordings
            .filter { it.id != null }
            .filter { UploadRules.needsUpload(recordingUploadState(it, snapshot)) }
            .forEach(::send)
    }

    override fun onCleared() {
        // Scanning is only useful while the screen is open; the connection and recording stay.
        controller.stopScan()
    }
}

/** Upload state of a saved recording; an unreadable file is shown as invalid and never queued. */
fun recordingUploadState(
    recording: SavedRecording,
    snapshot: SyncSnapshot,
): RecordingUploadState {
    val id = recording.id ?: return RecordingUploadState.Failed(UploadError.RECORDING_INVALID)
    return UploadRules.recordingStateOf(
        configured = snapshot.config != null,
        uploaded = id in snapshot.recordingsUploaded,
        lastError = snapshot.recordingErrors[id],
    )
}
