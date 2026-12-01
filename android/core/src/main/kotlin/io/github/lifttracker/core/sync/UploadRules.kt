// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sync

/** How an HTTP status code of the backend is read (docs/api.md). */
enum class HttpOutcome { OK, CONFLICT, UNAUTHORIZED, CLIENT_ERROR, SERVER_ERROR }

/** Why an upload did not complete. */
enum class UploadError(
    val retryable: Boolean,
) {
    UNREACHABLE(true),
    SERVER(true),
    UNAUTHORIZED(false),
    RECORDING_CONFLICT(false),
    RECORDING_MISSING(false),
    RECORDING_INVALID(false),
    REJECTED(false),
}

/** Result of the "test connection" call. */
enum class ConnectionStatus { OK, UNAUTHORIZED, UNREACHABLE, OTHER }

/** What the workout history shows for one workout. */
sealed interface UploadState {
    data object NotConfigured : UploadState

    data object Pending : UploadState

    data object Uploaded : UploadState

    data class Failed(
        val error: UploadError,
    ) : UploadState
}

/** What the saved-recordings list shows for one recording file. */
sealed interface RecordingUploadState {
    data object NotConfigured : RecordingUploadState

    data object NotSent : RecordingUploadState

    data object Sent : RecordingUploadState

    data class Failed(
        val error: UploadError,
    ) : RecordingUploadState
}

/** Pure decisions of the uploader: status code mapping and per-workout upload state. */
object UploadRules {
    private const val HTTP_OK_MIN = 200
    private const val HTTP_OK_MAX = 299
    private const val HTTP_CONFLICT = 409
    private const val HTTP_UNAUTHORIZED = 401
    private const val HTTP_SERVER_ERROR_MIN = 500

    fun classify(code: Int): HttpOutcome =
        when {
            code in HTTP_OK_MIN..HTTP_OK_MAX -> HttpOutcome.OK
            code == HTTP_CONFLICT -> HttpOutcome.CONFLICT
            code == HTTP_UNAUTHORIZED -> HttpOutcome.UNAUTHORIZED
            code >= HTTP_SERVER_ERROR_MIN -> HttpOutcome.SERVER_ERROR
            else -> HttpOutcome.CLIENT_ERROR
        }

    /** Error of a recording PUT, or null when stored. A 409 is a different file under the same id. */
    fun recordingError(code: Int): UploadError? =
        when (classify(code)) {
            HttpOutcome.OK -> null
            HttpOutcome.CONFLICT -> UploadError.RECORDING_CONFLICT
            HttpOutcome.UNAUTHORIZED -> UploadError.UNAUTHORIZED
            HttpOutcome.CLIENT_ERROR -> UploadError.REJECTED
            HttpOutcome.SERVER_ERROR -> UploadError.SERVER
        }

    /** Error of a workout PUT, or null when done. A 409 means the server keeps a newer copy: not an error. */
    fun workoutError(code: Int): UploadError? =
        when (classify(code)) {
            HttpOutcome.OK, HttpOutcome.CONFLICT -> null
            HttpOutcome.UNAUTHORIZED -> UploadError.UNAUTHORIZED
            HttpOutcome.CLIENT_ERROR -> UploadError.REJECTED
            HttpOutcome.SERVER_ERROR -> UploadError.SERVER
        }

    fun connectionStatus(code: Int): ConnectionStatus =
        when (classify(code)) {
            HttpOutcome.OK -> ConnectionStatus.OK
            HttpOutcome.UNAUTHORIZED -> ConnectionStatus.UNAUTHORIZED
            else -> ConnectionStatus.OTHER
        }

    /**
     * State of a workout: [uploadedUpdatedAt] is the `updated_at` of the last copy the server accepted (or already
     * had), [lastError] the reason of the last failed attempt since then.
     */
    fun stateOf(
        configured: Boolean,
        updatedAt: Long,
        uploadedUpdatedAt: Long?,
        lastError: UploadError?,
    ): UploadState =
        when {
            uploadedUpdatedAt != null && uploadedUpdatedAt >= updatedAt -> UploadState.Uploaded
            !configured -> UploadState.NotConfigured
            lastError != null -> UploadState.Failed(lastError)
            else -> UploadState.Pending
        }

    /** Workouts the "send all" action queues: not uploaded yet, or failed. */
    fun needsUpload(state: UploadState): Boolean = state is UploadState.Pending || state is UploadState.Failed

    /** State of a recording file; [uploaded] is whether the server is known to have it. */
    fun recordingStateOf(
        configured: Boolean,
        uploaded: Boolean,
        lastError: UploadError?,
    ): RecordingUploadState =
        when {
            uploaded -> RecordingUploadState.Sent
            !configured -> RecordingUploadState.NotConfigured
            lastError != null -> RecordingUploadState.Failed(lastError)
            else -> RecordingUploadState.NotSent
        }

    /** Recordings the "send all not sent" action queues: not sent yet, or failed. */
    fun needsUpload(state: RecordingUploadState): Boolean =
        state is RecordingUploadState.NotSent || state is RecordingUploadState.Failed
}
