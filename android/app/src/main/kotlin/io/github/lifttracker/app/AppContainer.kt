// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app

import android.content.Context
import io.github.lifttracker.app.data.ProfileRepository
import io.github.lifttracker.app.data.WorkoutRepository
import io.github.lifttracker.app.db.LiftTrackerDatabase
import io.github.lifttracker.app.health.HealthConnectSource
import io.github.lifttracker.app.health.HealthSync
import io.github.lifttracker.app.health.PrefsHealthStateStore
import io.github.lifttracker.app.sensor.SensorSessionController
import io.github.lifttracker.app.sync.RoomHistoryStore
import io.github.lifttracker.app.sync.ServerApi
import io.github.lifttracker.app.sync.SyncStore
import io.github.lifttracker.app.sync.WorkoutDownloader
import io.github.lifttracker.app.sync.WorkoutUploader
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/** Manual dependency container (ADR 0011): one instance per process, built lazily. */
class AppContainer(
    context: Context,
) {
    private val appContext = context.applicationContext

    val database: LiftTrackerDatabase by lazy { LiftTrackerDatabase.create(appContext) }

    val profiles: ProfileRepository by lazy {
        ProfileRepository(
            userDao = database.userDao(),
            prefs = appContext.getSharedPreferences("lifttracker", Context.MODE_PRIVATE),
        )
    }

    /** Sensor connection and recording, kept alive across screens. */
    val sensorSession: SensorSessionController by lazy {
        SensorSessionController(
            context = appContext,
            scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate),
            recordingDao = database.recordingDao(),
            sync = sync,
        )
    }

    val workouts: WorkoutRepository by lazy {
        WorkoutRepository(
            workoutDao = database.workoutDao(),
            exerciseDao = database.exerciseDao(),
            recordingDao = database.recordingDao(),
            appVersion = appVersionName(),
        )
    }

    /** Server settings and upload state; a private file of its own, never exported. */
    val sync: SyncStore by lazy {
        SyncStore(appContext.getSharedPreferences("lifttracker_server", Context.MODE_PRIVATE))
    }

    val uploader: WorkoutUploader by lazy { WorkoutUploader(workouts, sync) }

    val downloader: WorkoutDownloader by lazy {
        WorkoutDownloader(RoomHistoryStore(database), { sync.config }, sync::markUploaded)
    }

    /** Reads the phone's health store and uploads it; does nothing without a server or permissions. */
    val healthSync: HealthSync by lazy {
        HealthSync(
            source = HealthConnectSource(appContext),
            store =
                PrefsHealthStateStore(appContext.getSharedPreferences("lifttracker_health", Context.MODE_PRIVATE)),
            server = { sync.config },
            api = ServerApi(),
        )
    }

    private val healthScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    /** Outlives the screen that asked for it. */
    fun syncHealth(onlyIfDue: Boolean) {
        healthScope.launch { if (onlyIfDue) healthSync.syncIfDue() else healthSync.sync() }
    }

    private fun appVersionName(): String =
        appContext.packageManager
            .getPackageInfo(appContext.packageName, 0)
            .versionName
            .orEmpty()
}
