// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app

import android.content.Context
import android.os.Build
import android.os.SystemClock
import io.github.lifttracker.app.data.ProfileRepository
import io.github.lifttracker.app.data.WorkoutRepository
import io.github.lifttracker.app.db.LiftTrackerDatabase
import io.github.lifttracker.app.garmin.GarminLink
import io.github.lifttracker.app.health.HealthConnectSource
import io.github.lifttracker.app.health.HealthSync
import io.github.lifttracker.app.health.PrefsHealthStateStore
import io.github.lifttracker.app.sensor.SensorSessionController
import io.github.lifttracker.app.sync.RoomHistoryStore
import io.github.lifttracker.app.sync.ServerApi
import io.github.lifttracker.app.sync.SyncStore
import io.github.lifttracker.app.sync.WorkoutDownloader
import io.github.lifttracker.app.sync.WorkoutUploader
import io.github.lifttracker.app.treadmill.BeltStopNotification
import io.github.lifttracker.app.treadmill.CardioStore
import io.github.lifttracker.app.treadmill.CardioSync
import io.github.lifttracker.app.treadmill.HeartSources
import io.github.lifttracker.app.treadmill.KableStrapMonitor
import io.github.lifttracker.app.treadmill.KeyValues
import io.github.lifttracker.app.treadmill.LiveHeartSource
import io.github.lifttracker.app.treadmill.PrefsKeyValues
import io.github.lifttracker.app.treadmill.TreadmillClock
import io.github.lifttracker.app.treadmill.TreadmillHandoff
import io.github.lifttracker.app.treadmill.TreadmillMemory
import io.github.lifttracker.app.treadmill.TreadmillOutputs
import io.github.lifttracker.app.treadmill.TreadmillRecording
import io.github.lifttracker.app.treadmill.TreadmillRecordingService
import io.github.lifttracker.app.treadmill.WatchSetTicks
import io.github.lifttracker.app.treadmill.feedDistance
import io.github.lifttracker.app.treadmill.recordedDistance
import io.github.lifttracker.app.units.UnitSettings
import io.github.lifttracker.app.watch.WatchLink
import io.github.lifttracker.app.watch.WatchOpener
import io.github.lifttracker.app.web.PAGE_FOLDER
import io.github.lifttracker.app.web.PageCopy
import io.github.lifttracker.app.web.RestBeepSettings
import io.github.lifttracker.core.sync.ClaimResult
import io.github.lifttracker.core.sync.PairingClaim
import io.github.lifttracker.core.testlog.TestMode
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.io.File

/** Manual dependency container (ADR 0011): one instance per process, built lazily. */
private const val HEART_FRESH_MS = 10_000L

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

    /** The units the person reads, as the page last said. */
    val units: UnitSettings by lazy {
        UnitSettings(PrefsKeyValues(appContext.getSharedPreferences("lifttracker", Context.MODE_PRIVATE)))
    }

    /** Whether the end of a rest also beeps, as the page last said. */
    val restBeep: RestBeepSettings by lazy {
        RestBeepSettings(PrefsKeyValues(appContext.getSharedPreferences("lifttracker", Context.MODE_PRIVATE)))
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

    /** The switch and the files of docs/test-mode.md. */
    val testMode: TestMode by lazy { testMode(appContext, appVersionName()) }

    /** The workout in progress on the watch (docs/watch-protocol.md). */
    val watch: WatchLink by lazy {
        WatchLink(
            appContext,
            { testMode.log },
            onMessage = { watchSetTicks.receive(it) },
            openWatch = WatchOpener(appContext) { testMode.log }::onSnapshot,
        )
    }

    /** The same for a Garmin watch (docs/garmin.md). */
    val garmin: GarminLink by lazy { GarminLink(appContext, watch) }

    private val watchSetTicks: WatchSetTicks by lazy { WatchSetTicks(treadmill) }

    /** Tells the page that a treadmill result waits for it or the recorded set changed; null without a page. */
    var treadmillPage: (() -> Unit)? = null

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
        SyncStore(
            appContext.getSharedPreferences("lifttracker_server", Context.MODE_PRIVATE),
            hasPage = appContext.assets.list(PAGE_FOLDER)?.contains("index.html") == true,
        )
    }

    /** The second copy of the data of the page inside the app (docs/app-host.md). */
    val pageCopy: PageCopy by lazy { PageCopy(File(appContext.noBackupFilesDir, "page-copy.json")) }

    /** What a server that is left hands to the phone's page; kept and excluded from backups as the copy is. */
    val pageHand: PageCopy by lazy { PageCopy(File(appContext.noBackupFilesDir, "page-hand.json")) }

    /** Claims a pairing code under the phone's model name. */
    suspend fun claimPairing(
        server: String,
        code: String,
    ): ClaimResult = ServerApi().claimPairing(server, code, PairingClaim.label(Build.MODEL.orEmpty()))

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

    private val cardioStore: CardioStore by lazy { CardioStore(File(appContext.filesDir, "cardio")) }

    /** The remembered treadmill, the range and the set of the web app waiting for a session. */
    private val treadmillValues: KeyValues by lazy {
        PrefsKeyValues(appContext.getSharedPreferences("lifttracker_treadmill", Context.MODE_PRIVATE))
    }

    val treadmillMemory: TreadmillMemory by lazy { TreadmillMemory(treadmillValues) }

    val treadmillHandoff: TreadmillHandoff by lazy { TreadmillHandoff(treadmillValues) }

    /**
     * Heart rate from the watch during a workout, the first source of docs/treadmill.md.
     * A value older than 10 s is no value.
     */
    private val watchHeartRate =
        LiveHeartSource {
            watch.live.value
                ?.takeIf { SystemClock.elapsedRealtime() - it.atElapsedMs < HEART_FRESH_MS }
                ?.bpm
        }

    /** Treadmill connection and recording, kept alive across screens. */
    val treadmill: TreadmillRecording by lazy {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        TreadmillRecording(
            scope = scope,
            store = cardioStore,
            clock = TreadmillClock(elapsedMs = SystemClock::elapsedRealtime),
            onRecordingStarted = { TreadmillRecordingService.start(appContext) },
            sources =
                HeartSources(
                    watch = watchHeartRate,
                    strap = KableStrapMonitor(scope, SystemClock::elapsedRealtime),
                ),
            memory = treadmillMemory,
            handoff = treadmillHandoff,
            testLog = { testMode.log },
            outputs =
                TreadmillOutputs(
                    belt = BeltStopNotification(appContext),
                    onSaved = {
                        cardioSync.refresh()
                        syncCardio()
                    },
                    onEvent = ::sendEvent,
                    // Also after a press that saved a result for a set: that set is recorded no more.
                    onRecordedSet = { treadmillPage?.invoke() },
                ),
        ).also { recording ->
            // For the watch: the snapshot says how far the set being recorded has got.
            scope.launch { feedDistance(recording.state, recording::recordedDistance, watch::tellDistance) }
        }
    }

    /** Saved treadmill sessions and their upload. */
    val cardioSync: CardioSync by lazy { CardioSync(cardioStore, { sync.config }, ServerApi()) }

    private val cardioScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    /** Retries the sessions not uploaded yet; does nothing without a server. */
    fun syncCardio() {
        cardioScope.launch { cardioSync.syncPending() }
    }

    /** For home automations (docs/automations.md): sent once and forgotten, lost without a server. */
    fun sendEvent(event: String) {
        val config = sync.config ?: return
        cardioScope.launch { ServerApi().postEvent(config, event) }
    }

    private fun appVersionName(): String =
        appContext.packageManager
            .getPackageInfo(appContext.packageName, 0)
            .versionName
            .orEmpty()
}
