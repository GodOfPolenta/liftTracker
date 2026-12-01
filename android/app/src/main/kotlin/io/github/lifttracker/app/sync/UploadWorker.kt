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
import java.util.concurrent.TimeUnit

/** Background upload of one workout; retried with exponential backoff while the server is unreachable. */
class UploadWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val id = inputData.getString(KEY_WORKOUT_ID) ?: return Result.failure()
        val uploader = (applicationContext as LiftTrackerApplication).container.uploader
        return when (val r = uploader.upload(id)) {
            is UploadResult.Failed -> if (r.error.retryable) Result.retry() else Result.failure()
            else -> Result.success()
        }
    }

    companion object {
        private const val KEY_WORKOUT_ID = "workout_id"
        private const val BACKOFF_SECONDS = 30L

        /** Unique work per workout: queuing it twice does not start two uploads. */
        fun enqueue(
            context: Context,
            workoutId: String,
        ) {
            val request =
                OneTimeWorkRequestBuilder<UploadWorker>()
                    .setInputData(workDataOf(KEY_WORKOUT_ID to workoutId))
                    .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, BACKOFF_SECONDS, TimeUnit.SECONDS)
                    .build()
            WorkManager
                .getInstance(context)
                .enqueueUniqueWork("upload-$workoutId", ExistingWorkPolicy.KEEP, request)
        }
    }
}
