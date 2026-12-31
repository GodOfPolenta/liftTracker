// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app

import android.content.Intent
import android.content.res.Configuration
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import io.github.lifttracker.app.data.deviceLocale
import io.github.lifttracker.app.network.LocalNetworkAccess
import io.github.lifttracker.app.ui.AppNavigation
import io.github.lifttracker.app.ui.pairing.PairingActions
import io.github.lifttracker.app.ui.pairing.PairingDialog
import io.github.lifttracker.app.ui.pairing.PairingViewModel
import io.github.lifttracker.app.ui.profiles.ProfilesViewModel
import io.github.lifttracker.app.ui.theme.LiftTrackerTheme
import io.github.lifttracker.app.ui.web.PhoneDialog
import io.github.lifttracker.app.web.WebAppHost
import io.github.lifttracker.app.web.linkPath
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

@Suppress("TooManyFunctions") // Mostly the overrides of the activity.
class MainActivity : ComponentActivity() {
    private val webApp = WebAppHost(this)
    private val localNetwork = LocalNetworkAccess(this)
    private var connecting: Job? = null

    /** Set by a tap on the rest notification or by a link to a page until the Workout tab is shown. */
    private var openWorkout by mutableStateOf(false)

    /** Set by a tap on the notification of a Garmin watch that asks to connect, until its settings are shown. */
    private var openWatch by mutableStateOf(false)

    private val pairing: PairingViewModel by viewModels {
        viewModelFactory { initializer { PairingViewModel(pairingActions()) } }
    }

    private fun pairingActions(): PairingActions {
        val container = (application as LiftTrackerApplication).container
        return PairingActions(
            currentServer = { container.sync.config?.url },
            onPhonePage = { container.sync.snapshot.value.showsPhonePage },
            unsent = { container.sync.snapshot.value.unsent },
            claim = container::claimPairing,
            save = container.sync::saveConfig,
            ensureProfile = { name -> container.profiles.ensureActive(name, deviceLocale()) },
        )
    }

    /** "Only this phone": the profile is made without asking, then the page inside the app is shown. */
    private fun usePhonePage() {
        val container = (application as LiftTrackerApplication).container
        lifecycleScope.launch {
            container.profiles.ensureActive(getString(R.string.profiles_default_name), deviceLocale())
            container.sync.choosePhoneOnly()
        }
    }

    /** The system's question comes first, when the server is on the home network. */
    private fun connectPairing() {
        val server =
            pairing.state.value
                ?.link
                ?.server ?: return
        if (connecting?.isActive == true) return
        connecting =
            lifecycleScope.launch {
                localNetwork.ask(server)
                // Another link, or a cancel, may have arrived in the meantime.
                if (pairing.state.value
                        ?.link
                        ?.server == server
                ) {
                    pairing.connect()
                }
            }
    }

    /** Any web page can send a link: a pairing one only opens a question, another only shows a page. */
    private fun openLink(intent: Intent) {
        if (intent.action != Intent.ACTION_VIEW) return
        // Reopening from the recent apps repeats the link, whose code is spent.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        val link = intent.dataString ?: return
        val path = linkPath(link)
        if (path == null) {
            pairing.open(link)
        } else {
            webApp.openLink(path)
            openWorkout = true
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        openLink(intent)
        if (intent.action == ACTION_OPEN_WORKOUT) openWorkout = true
        if (intent.action == ACTION_OPEN_TREADMILL) webApp.showTreadmill()
        if (intent.action == ACTION_OPEN_WATCH) openWatch = true
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        // The system bar icons follow a light/dark change without the activity being recreated.
        enableEdgeToEdge()
        window.setBackgroundDrawableResource(R.color.window_background)
        webApp.themeChanged()
    }

    override fun onDestroy() {
        webApp.destroy()
        super.onDestroy()
    }

    override fun onResume() {
        super.onResume()
        // Android may have refused to start the watch link from the background.
        (application as LiftTrackerApplication).container.watch.ensureService()
        (application as LiftTrackerApplication).container.garmin.ensureService()
        (application as LiftTrackerApplication).container.treadmill.ensureService()
    }

    override fun onStart() {
        super.onStart()
        val container = (application as LiftTrackerApplication).container
        // Health Connect can only be read in the foreground; throttled inside.
        container.syncHealth(onlyIfDue = true)
        container.syncCardio()
        container.watch.screenOn()
    }

    override fun onStop() {
        // A recreation is not leaving the app.
        if (!isChangingConfigurations) (application as LiftTrackerApplication).container.watch.screenOff()
        super.onStop()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val container = (application as LiftTrackerApplication).container
        if (savedInstanceState == null && intent.action == ACTION_OPEN_WORKOUT) openWorkout = true
        if (savedInstanceState == null && intent.action == ACTION_OPEN_TREADMILL) webApp.showTreadmill()
        if (savedInstanceState == null && intent.action == ACTION_OPEN_WATCH) openWatch = true
        if (savedInstanceState == null) openLink(intent)
        setContent {
            LiftTrackerTheme {
                val vm: ProfilesViewModel =
                    viewModel(factory = viewModelFactory { initializer { ProfilesViewModel(container.profiles) } })
                val state by vm.state.collectAsStateWithLifecycle()
                val question by pairing.state.collectAsStateWithLifecycle()
                val connected by pairing.connected.collectAsStateWithLifecycle()
                LaunchedEffect(connected) {
                    // The same way the rest notification gets to the web app.
                    if (connected) {
                        openWorkout = true
                        pairing.connectedShown()
                    }
                }
                if (state.loading) return@LiftTrackerTheme
                AppNavigation(
                    active = state.active,
                    profiles = state,
                    onCreateProfile = vm::create,
                    onSelectProfile = vm::select,
                    onDeleteProfile = vm::delete,
                    webApp = webApp,
                    localNetwork = localNetwork,
                    openWorkout = openWorkout,
                    onWorkoutOpened = { openWorkout = false },
                    openWatch = openWatch,
                    onWatchOpened = { openWatch = false },
                    onUsePhonePage = ::usePhonePage,
                )
                webApp.phone.question?.let { PhoneDialog(it, onAnswer = webApp.phone::answer) }
                question?.let {
                    PairingDialog(it, localNetwork, onConnect = ::connectPairing, onCancel = pairing::cancel)
                }
            }
        }
    }

    companion object {
        const val ACTION_OPEN_WORKOUT = "io.github.lifttracker.app.OPEN_WORKOUT"

        /** A tap on the Garmin notification while a watch asks to connect: the watch settings, with the question. */
        const val ACTION_OPEN_WATCH = "io.github.lifttracker.app.OPEN_WATCH"

        /** A tap on the notification of a treadmill recording. */
        const val ACTION_OPEN_TREADMILL = "io.github.lifttracker.app.OPEN_TREADMILL"
    }
}
