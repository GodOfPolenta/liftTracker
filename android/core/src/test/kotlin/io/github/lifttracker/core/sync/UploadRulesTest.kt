// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sync

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class UploadRulesTest {
    @Test
    fun `classifies status codes`() {
        assertEquals(HttpOutcome.OK, UploadRules.classify(200))
        assertEquals(HttpOutcome.CONFLICT, UploadRules.classify(409))
        assertEquals(HttpOutcome.UNAUTHORIZED, UploadRules.classify(401))
        assertEquals(HttpOutcome.CLIENT_ERROR, UploadRules.classify(400))
        assertEquals(HttpOutcome.CLIENT_ERROR, UploadRules.classify(302))
        assertEquals(HttpOutcome.SERVER_ERROR, UploadRules.classify(503))
    }

    @Test
    fun `recording and workout errors`() {
        assertNull(UploadRules.recordingError(200))
        assertEquals(UploadError.RECORDING_CONFLICT, UploadRules.recordingError(409))
        assertEquals(UploadError.UNAUTHORIZED, UploadRules.recordingError(401))
        assertEquals(UploadError.REJECTED, UploadRules.recordingError(400))
        assertEquals(UploadError.SERVER, UploadRules.recordingError(500))
        assertNull(UploadRules.workoutError(200))
        assertNull(UploadRules.workoutError(409))
        assertEquals(UploadError.UNAUTHORIZED, UploadRules.workoutError(401))
        assertEquals(UploadError.REJECTED, UploadRules.workoutError(422))
    }

    @Test
    fun `retry only transient errors`() {
        assertTrue(UploadError.UNREACHABLE.retryable)
        assertTrue(UploadError.SERVER.retryable)
        assertFalse(UploadError.UNAUTHORIZED.retryable)
        assertFalse(UploadError.RECORDING_CONFLICT.retryable)
    }

    @Test
    fun `connection status`() {
        assertEquals(ConnectionStatus.OK, UploadRules.connectionStatus(200))
        assertEquals(ConnectionStatus.UNAUTHORIZED, UploadRules.connectionStatus(401))
        assertEquals(ConnectionStatus.OTHER, UploadRules.connectionStatus(404))
        assertEquals(ConnectionStatus.OTHER, UploadRules.connectionStatus(500))
    }

    @Test
    fun `upload state decisions`() {
        assertEquals(UploadState.NotConfigured, UploadRules.stateOf(false, 10, null, null))
        assertEquals(UploadState.Pending, UploadRules.stateOf(true, 10, null, null))
        assertEquals(UploadState.Uploaded, UploadRules.stateOf(true, 10, 10, null))
        assertEquals(UploadState.Uploaded, UploadRules.stateOf(false, 10, 12, UploadError.SERVER))
        assertEquals(UploadState.Pending, UploadRules.stateOf(true, 11, 10, null))
        assertEquals(UploadState.Failed(UploadError.SERVER), UploadRules.stateOf(true, 11, 10, UploadError.SERVER))
        assertTrue(UploadRules.needsUpload(UploadState.Pending))
        assertTrue(UploadRules.needsUpload(UploadState.Failed(UploadError.UNREACHABLE)))
        assertFalse(UploadRules.needsUpload(UploadState.Uploaded))
        assertFalse(UploadRules.needsUpload(UploadState.NotConfigured))
    }

    @Test
    fun `recording state decisions`() {
        assertEquals(RecordingUploadState.NotConfigured, UploadRules.recordingStateOf(false, false, null))
        assertEquals(RecordingUploadState.NotSent, UploadRules.recordingStateOf(true, false, null))
        assertEquals(RecordingUploadState.Sent, UploadRules.recordingStateOf(true, true, null))
        assertEquals(RecordingUploadState.Sent, UploadRules.recordingStateOf(false, true, UploadError.SERVER))
        assertEquals(
            RecordingUploadState.Failed(UploadError.RECORDING_CONFLICT),
            UploadRules.recordingStateOf(true, false, UploadError.RECORDING_CONFLICT),
        )
        assertTrue(UploadRules.needsUpload(RecordingUploadState.NotSent))
        assertTrue(UploadRules.needsUpload(RecordingUploadState.Failed(UploadError.SERVER)))
        assertFalse(UploadRules.needsUpload(RecordingUploadState.Sent))
        assertFalse(UploadRules.needsUpload(RecordingUploadState.NotConfigured))
    }
}
