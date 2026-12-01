// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.sync

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import io.github.lifttracker.app.LiftTrackerApplication
import java.io.File
import java.util.concurrent.TimeUnit

/** Background upload of one recording file, with or without a workout; retried while the server is unreachable. */
class RecordingUploadWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val path = inputData.getString(KEY_PATH) ?: return Result.failure()
        val uploader = (applicationContext as LiftTrackerApplication).container.uploader
        return when (val r = uploader.uploadRecording(File(path))) {
            is UploadResult.Failed -> if (r.error.retryable) Result.retry() else Result.failure()
            else -> Result.success()
        }
    }

    companion object {
        private const val KEY_PATH = "path"
        private const val BACKOFF_SECONDS = 30L

        /** Unique work per recording id: queuing it twice does not start two uploads. */
        fun enqueue(
            context: Context,
            recordingId: String,
            file: File,
        ) {
            val request =
                OneTimeWorkRequestBuilder<RecordingUploadWorker>()
                    .setInputData(workDataOf(KEY_PATH to file.absolutePath))
                    .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, BACKOFF_SECONDS, TimeUnit.SECONDS)
                    .build()
            WorkManager
                .getInstance(context)
                .enqueueUniqueWork("upload-recording-$recordingId", ExistingWorkPolicy.KEEP, request)
        }
    }
}
