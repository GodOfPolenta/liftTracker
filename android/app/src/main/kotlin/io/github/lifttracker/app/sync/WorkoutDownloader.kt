// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.sync

import io.github.lifttracker.core.workout.WorkoutDocument

/** What the downloader needs from local storage; the Room implementation inserts in one transaction. */
interface HistoryStore {
    suspend fun hasWorkout(id: String): Boolean

    /** The ids among [ids] that already exist as exercises. */
    suspend fun existingExerciseIds(ids: List<String>): Set<String>

    /** Inserts the new exercises, the workout, its exercises and sets, all or nothing. */
    suspend fun insert(imported: ImportedWorkout)
}

/** Totals of a download run. */
data class DownloadSummary(
    val downloaded: Int,
    val alreadyPresent: Int,
    val failed: Int,
)

/** Outcome of [WorkoutDownloader.download]. */
sealed interface DownloadResult {
    data class Done(
        val summary: DownloadSummary,
    ) : DownloadResult

    data object NotConfigured : DownloadResult

    /** The list call failed: [code] is the HTTP status, null when the server was unreachable. */
    data class ListFailed(
        val code: Int?,
    ) : DownloadResult
}

/** Pulls the user's workouts from the server into a local profile (docs/api.md, "Downloading history"). */
class WorkoutDownloader(
    private val store: HistoryStore,
    private val config: () -> ServerConfig?,
    /** Called with (workout id, `updated_at`) after a workout is stored, so it is not seen as waiting for upload. */
    private val markUploaded: (String, Long) -> Unit,
    private val api: ServerApi = ServerApi(),
) {
    /**
     * Downloads every listed workout the device does not have, under [userId]. [onProgress] gets (done, total)
     * after each workout. A failing workout is counted and the run goes on.
     */
    suspend fun download(
        userId: String,
        onProgress: (Int, Int) -> Unit = { _, _ -> },
    ): DownloadResult {
        val config = config() ?: return DownloadResult.NotConfigured
        val listed = api.listWorkouts(config)
        val ids =
            listed.body
                ?.takeIf { listed.code == HTTP_OK }
                ?.let { runCatching { WorkoutDocument.parseListIds(it) }.getOrNull() }
                ?: return DownloadResult.ListFailed(listed.code)
        var downloaded = 0
        var present = 0
        var failed = 0
        ids.forEachIndexed { index, id ->
            when (fetchOne(config, id, userId)) {
                Outcome.DOWNLOADED -> downloaded++
                Outcome.PRESENT -> present++
                Outcome.FAILED -> failed++
            }
            onProgress(index + 1, ids.size)
        }
        return DownloadResult.Done(DownloadSummary(downloaded, present, failed))
    }

    private enum class Outcome { DOWNLOADED, PRESENT, FAILED }

    private suspend fun fetchOne(
        config: ServerConfig,
        id: String,
        userId: String,
    ): Outcome {
        if (store.hasWorkout(id)) return Outcome.PRESENT
        val result = api.getWorkout(config, id)
        val body = result.body?.takeIf { result.code == HTTP_OK } ?: return Outcome.FAILED
        return try {
            val doc = WorkoutDocument.parse(body)
            val known = store.existingExerciseIds(doc.exercises.map { it.exerciseId }.distinct())
            store.insert(WorkoutImport.map(doc, userId, known))
            // The server already has this copy: it must not show up as waiting for upload.
            markUploaded(doc.id, doc.updatedAt)
            Outcome.DOWNLOADED
        } catch (_: IllegalArgumentException) {
            Outcome.FAILED
        } catch (_: android.database.sqlite.SQLiteException) {
            Outcome.FAILED
        }
    }

    private companion object {
        const val HTTP_OK = 200
    }
}
