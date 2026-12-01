// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.sync

import io.github.lifttracker.app.data.WorkoutRepository
import io.github.lifttracker.core.recording.RecordingArchive
import io.github.lifttracker.core.sync.UploadError
import io.github.lifttracker.core.sync.UploadRules
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File

/** Outcome of [WorkoutUploader.upload]. */
sealed interface UploadResult {
    data object Done : UploadResult

    /** The server already had a newer copy of the workout; it is marked as uploaded. */
    data object ServerHasNewer : UploadResult

    data object NotConfigured : UploadResult

    data object Missing : UploadResult

    data class Failed(
        val error: UploadError,
    ) : UploadResult
}

/** Sends a workout: its recording files first, then the workout document. Records the result in [store]. */
class WorkoutUploader(
    private val repo: WorkoutRepository,
    private val store: SyncStore,
    private val api: ServerApi = ServerApi(),
) {
    // One upload at a time: the same recording must not be sent twice in parallel.
    private val lock = Mutex()

    suspend fun upload(workoutId: String): UploadResult =
        lock.withLock {
            val config = store.config ?: return UploadResult.NotConfigured
            val result = run(config, workoutId)
            if (result is UploadResult.Failed) store.markError(workoutId, result.error)
            result
        }

    private suspend fun run(
        config: ServerConfig,
        workoutId: String,
    ): UploadResult {
        val actualSha = mutableMapOf<String, String>()
        val failure = sendRecordings(config, workoutId, actualSha)
        if (failure != null) return UploadResult.Failed(failure)
        val export = repo.export(workoutId, actualSha) ?: return UploadResult.Missing
        val code = api.putWorkout(config, workoutId, export.json).code
        val error = if (code == null) UploadError.UNREACHABLE else UploadRules.workoutError(code)
        if (error != null) return UploadResult.Failed(error)
        // The 409 case: the server keeps a newer copy; there is nothing left to send either way.
        store.markUploaded(workoutId, export.updatedAt)
        return if (code == HTTP_CONFLICT) UploadResult.ServerHasNewer else UploadResult.Done
    }

    /** Uploads the recording files; returns the first error, and fills [actualSha] where it differs from the DB. */
    private suspend fun sendRecordings(
        config: ServerConfig,
        workoutId: String,
        actualSha: MutableMap<String, String>,
    ): UploadError? {
        for (rec in repo.recordingsOf(workoutId)) {
            val file = File(rec.uri)
            if (!file.isFile) return UploadError.RECORDING_MISSING
            val (sha, error) = sendRecording(config, rec.id, file, workoutId)
            if (sha != rec.sha256) actualSha[rec.id] = sha
            if (error != null) return error
        }
        return null
    }

    /**
     * Sends one recording file unless the server already has these exact bytes, and records the result per recording.
     * Returns the recomputed hash (the stored one is not trusted blindly) and the error, if any.
     */
    private suspend fun sendRecording(
        config: ServerConfig,
        recordingId: String,
        file: File,
        workoutId: String?,
    ): Pair<String, UploadError?> {
        val sha = withContext(Dispatchers.IO) { ServerApi.sha256(file) }
        if (store.snapshot.value.recordingsUploaded[recordingId] == sha) return sha to null
        val code = api.putRecording(config, recordingId, file, sha, workoutId).code
        val error = if (code == null) UploadError.UNREACHABLE else UploadRules.recordingError(code)
        if (error ==
            null
        ) {
            store.markRecordingUploaded(recordingId, sha)
        } else {
            store.markRecordingError(recordingId, error)
        }
        return sha to error
    }

    /**
     * Sends a recording file that may have no workout (made on the Sensors screen, or by an older app version).
     * The id comes from `meta.json` inside the zip; the workout link, if any, from the recording row.
     */
    suspend fun uploadRecording(file: File): UploadResult =
        lock.withLock {
            val config = store.config ?: return UploadResult.NotConfigured
            if (!file.isFile) return UploadResult.Missing
            val id =
                withContext(Dispatchers.IO) { RecordingArchive.readRecordingId(file) }
                    ?: return UploadResult.Failed(UploadError.RECORDING_INVALID)
            val error = sendRecording(config, id, file, repo.recordingById(id)?.workoutId).second
            if (error != null) UploadResult.Failed(error) else UploadResult.Done
        }

    private companion object {
        const val HTTP_CONFLICT = 409
    }
}
