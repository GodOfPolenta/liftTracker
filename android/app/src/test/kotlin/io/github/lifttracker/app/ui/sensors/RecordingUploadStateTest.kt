// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.sensors

import io.github.lifttracker.app.sensor.SavedRecording
import io.github.lifttracker.app.sync.ServerConfig
import io.github.lifttracker.app.sync.SyncSnapshot
import io.github.lifttracker.core.sync.RecordingUploadState
import io.github.lifttracker.core.sync.UploadError
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

class RecordingUploadStateTest {
    private val config = ServerConfig("https://example.invalid", "t")
    private val rec = SavedRecording(File("a.lt-rec.zip"), 1, "id-1")

    private fun snapshot(
        config: ServerConfig? = this.config,
        uploaded: Map<String, String> = emptyMap(),
        errors: Map<String, UploadError> = emptyMap(),
    ) = SyncSnapshot(config, emptyMap(), emptyMap(), uploaded, errors)

    @Test
    fun `states follow the store`() {
        assertEquals(RecordingUploadState.NotConfigured, recordingUploadState(rec, snapshot(config = null)))
        assertEquals(RecordingUploadState.NotSent, recordingUploadState(rec, snapshot()))
        assertEquals(RecordingUploadState.Sent, recordingUploadState(rec, snapshot(uploaded = mapOf("id-1" to "abc"))))
        assertEquals(
            RecordingUploadState.Failed(UploadError.RECORDING_CONFLICT),
            recordingUploadState(rec, snapshot(errors = mapOf("id-1" to UploadError.RECORDING_CONFLICT))),
        )
    }

    @Test
    fun `a file without a readable id is invalid`() {
        assertEquals(
            RecordingUploadState.Failed(UploadError.RECORDING_INVALID),
            recordingUploadState(rec.copy(id = null), snapshot()),
        )
    }
}
