// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.FitnessCenter
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import io.github.lifttracker.app.R
import io.github.lifttracker.app.network.LocalNetworkAccess
import io.github.lifttracker.app.sync.SyncSnapshot
import io.github.lifttracker.app.ui.health.HealthDataScreen
import io.github.lifttracker.app.ui.history.HistoryScreen
import io.github.lifttracker.app.ui.history.OldWorkoutsScreen
import io.github.lifttracker.app.ui.home.HomeScreen
import io.github.lifttracker.app.ui.more.MoreScreen
import io.github.lifttracker.app.ui.profiles.ProfilesScreen
import io.github.lifttracker.app.ui.profiles.ProfilesState
import io.github.lifttracker.app.ui.sensors.SensorsScreen
import io.github.lifttracker.app.ui.settings.ServerSettingsScreen
import io.github.lifttracker.app.ui.treadmill.TreadmillProbeScreen
import io.github.lifttracker.app.ui.treadmill.TreadmillScreen
import io.github.lifttracker.app.ui.web.WebAppScreen
import io.github.lifttracker.app.ui.welcome.WelcomeScreen
import io.github.lifttracker.app.ui.workout.WorkoutScreen
import io.github.lifttracker.app.ui.workout.WorkoutViewModel
import io.github.lifttracker.app.web.SettingsSubject
import io.github.lifttracker.app.web.WebAppHost
import io.github.lifttracker.app.web.showsBottomBar
import io.github.lifttracker.core.model.User

private enum class Tab(
    val label: Int,
    val icon: ImageVector,
) {
    WORKOUT(R.string.tab_workout, Icons.Filled.FitnessCenter),
    TODAY(R.string.tab_today, Icons.Filled.Home),
    HISTORY(R.string.tab_history, Icons.Filled.History),
    MORE(R.string.tab_more, Icons.Filled.MoreHoriz),
}

/**
 * State-based navigation: four tabs with a bottom bar, and full-screen destinations
 * (workout, sensors, server, treadmill, profiles) that replace the whole UI until back.
 * The first tab, the web app, is where the app starts when there is a page to show: a server's or the phone's.
 */
@Composable
fun AppNavigation(
    active: User?,
    profiles: ProfilesState,
    onCreateProfile: (name: String, locale: String) -> Unit,
    onSelectProfile: (String) -> Unit,
    onDeleteProfile: (String) -> Unit,
    webApp: WebAppHost,
    localNetwork: LocalNetworkAccess,
    openWorkout: Boolean,
    onWorkoutOpened: () -> Unit,
    openWatch: Boolean,
    onWatchOpened: () -> Unit,
    onUsePhonePage: () -> Unit,
) {
    val server by webApp.server.collectAsStateWithLifecycle()
    val home = if (server.pageUrl != null) Tab.WORKOUT else Tab.TODAY
    var tab by rememberSaveable { mutableIntStateOf(home.ordinal) }
    var showProfiles by rememberSaveable { mutableStateOf(false) }
    var showTreadmill by rememberSaveable { mutableStateOf(false) }
    var showProbe by rememberSaveable { mutableStateOf(false) }
    var showSensors by rememberSaveable { mutableStateOf(false) }
    var showServer by rememberSaveable { mutableStateOf(false) }
    var showWorkout by rememberSaveable { mutableStateOf(false) }
    var showHealth by rememberSaveable { mutableStateOf(false) }
    // The settings over the web app: the whole page or a part of it; null when not open.
    var settingsPart by rememberSaveable { mutableStateOf<SettingsSubject?>(null) }
    var showOld by rememberSaveable { mutableStateOf(false) }
    var fromWelcome by rememberSaveable { mutableStateOf(false) }

    // Back to the tabs, before a notification shows its page.
    val closeScreens = {
        showProfiles = false
        showTreadmill = false
        showProbe = false
        showSensors = false
        showServer = false
        showWorkout = false
        showHealth = false
        settingsPart = null
        showOld = false
    }

    // Also after a server was left: the phone's page is on the Workout tab.
    OnWorkoutRequest(openWorkout, leftServer = webApp.phonePageRequested) {
        closeScreens()
        tab = Tab.WORKOUT.ordinal
        onWorkoutOpened()
        webApp.phonePageShown()
    }

    OnWatchRequest(openWatch) {
        closeScreens()
        settingsPart = SettingsSubject.WATCH
        onWatchOpened()
    }

    OnTreadmillRequest(webApp) {
        showProfiles = false
        showProbe = false
        showSensors = false
        showServer = false
        showWorkout = false
        showHealth = false
        settingsPart = null
        showOld = false
        showTreadmill = true
    }

    // Asked by the first screen or by the page: once connected, back lands on the server's page.
    val openServerForPage = {
        fromWelcome = true
        showServer = true
    }
    OnServerRequest(webApp, openServerForPage)

    val openTreadmill = {
        webApp.treadmillOpenedByHand()
        showTreadmill = true
    }
    OnSettingsRequest(
        webApp = webApp,
        onMachines = openTreadmill,
        onHealth = { showHealth = true },
        onSettings = { settingsPart = it },
    )

    val usePhonePage = {
        onUsePhonePage()
        settingsPart = null
        tab = Tab.WORKOUT.ordinal
    }

    // Nothing chosen yet and nobody on this phone: the choice comes before anything else.
    if (isFirstStart(active, profiles, server) && !showServer) {
        WelcomeScreen(
            hasPage = webApp.hasPage,
            onUsePhone = usePhonePage,
            onConnect = openServerForPage,
        )
        return
    }

    // The server screen opened from the first one has no profile yet: connecting makes it.
    if (showsProfiles(showProfiles, active, showServer)) {
        ProfilesPage(
            state = profiles,
            hasProfile = active != null,
            onCreate = onCreateProfile,
            onSelect = onSelectProfile,
            onDelete = onDeleteProfile,
            onClose = { showProfiles = false },
        )
        return
    }
    val part = settingsPart
    when {
        showServer ->
            ServerSettingsScreen(
                vm = viewModel(),
                localNetwork = localNetwork,
                onBack = {
                    showServer = false
                    // Connected from the first screen or from the page: on to the server's page.
                    tab = tabAfterServer(tab, fromWelcome, server)
                    fromWelcome = false
                },
            )
        showHealth -> HealthDataScreen(vm = viewModel(), onBack = { showHealth = false })
        showSensors -> SensorsScreen(vm = viewModel(), onBack = { showSensors = false })
        showWorkout ->
            WorkoutScreen(
                vm = viewModel(),
                onBack = { showWorkout = false },
                onOpenSensors = { showSensors = true },
                onOpenServer = { showServer = true },
            )
        showProbe -> TreadmillProbeScreen(vm = viewModel(), onBack = { showProbe = false })
        showTreadmill ->
            TreadmillScreen(
                vm = viewModel(),
                kind = webApp.machineKind,
                onBack = { showTreadmill = false },
                onSavedForWorkout = {
                    showTreadmill = false
                    settingsPart = null
                    tab = Tab.WORKOUT.ordinal
                    webApp.treadmillChanged()
                },
            )
        showOld ->
            OldWorkoutsScreen(vm = viewModel(), onBack = { showOld = false }, onResume = { showWorkout = true })
        part != null -> {
            // Opened from the web page; the screens opened from here come back to it.
            BackHandler { settingsPart = null }
            MoreScreen(
                part = part,
                onOpenProfiles = { showProfiles = true },
                onOpenSensors = { showSensors = true },
                onOpenProbe = { showProbe = true },
                onOpenServer = { showServer = true },
                onOpenTreadmill = openTreadmill,
                onOpenHealth = { showHealth = true },
                onUsePhonePage = usePhonePage,
                onOpenOldWorkouts = { showOld = true },
                onBack = { settingsPart = null },
            )
        }
        // Null only for a moment, while the first profile is made.
        active != null ->
            Tabs(
                user = active,
                selected = Tab.entries[tab],
                home = home,
                webApp = webApp,
                localNetwork = localNetwork,
                onSelect = { tab = it.ordinal },
                onOpenProfiles = { showProfiles = true },
                onOpenWorkout = { showWorkout = true },
                onOpenSensors = { showSensors = true },
                onOpenProbe = { showProbe = true },
                onOpenServer = { showServer = true },
                onOpenTreadmill = openTreadmill,
                onOpenHealth = { showHealth = true },
                onUsePhonePage = usePhonePage,
                onOpenOldWorkouts = { showOld = true },
            )
    }
}

private fun isFirstStart(
    active: User?,
    profiles: ProfilesState,
    server: SyncSnapshot,
): Boolean = active == null && profiles.profiles.isEmpty() && server.pageUrl == null

private fun showsProfiles(
    asked: Boolean,
    active: User?,
    showServer: Boolean,
): Boolean = asked || (active == null && !showServer)

private fun tabAfterServer(
    tab: Int,
    fromWelcome: Boolean,
    server: SyncSnapshot,
): Int = if (fromWelcome && server.pageUrl != null) Tab.WORKOUT.ordinal else tab

/** The profiles; without one yet there is no way back. */
@Composable
private fun ProfilesPage(
    state: ProfilesState,
    hasProfile: Boolean,
    onCreate: (name: String, locale: String) -> Unit,
    onSelect: (String) -> Unit,
    onDelete: (String) -> Unit,
    onClose: () -> Unit,
) {
    if (hasProfile) BackHandler(onBack = onClose)
    ProfilesScreen(
        state = state,
        onCreate = onCreate,
        onSelect = { id ->
            onSelect(id)
            onClose()
        },
        onDelete = onDelete,
        onDone = if (hasProfile) onClose else null,
    )
}

/** A tap on a notification, a pairing that succeeded or a server left asked for the Workout tab. */
@Composable
private fun OnWorkoutRequest(
    requested: Boolean,
    leftServer: Boolean,
    open: () -> Unit,
) {
    LaunchedEffect(requested, leftServer) {
        if (requested || leftServer) open()
    }
}

/** A tap on a notification asked for the watch settings. */
@Composable
private fun OnWatchRequest(
    requested: Boolean,
    open: () -> Unit,
) {
    LaunchedEffect(requested) {
        if (requested) open()
    }
}

/** The page asked for the treadmill screen (docs/app-host.md). */
@Composable
private fun OnTreadmillRequest(
    webApp: WebAppHost,
    open: () -> Unit,
) {
    LaunchedEffect(webApp.treadmillRequested) {
        if (webApp.treadmillRequested) {
            open()
            webApp.treadmillShown()
        }
    }
}

/**
 * The page asked for the app's settings, all or one subject (docs/app-host.md). Machines and health have a screen
 * of their own, and back goes from it to the web page.
 */
@Composable
private fun OnSettingsRequest(
    webApp: WebAppHost,
    onMachines: () -> Unit,
    onHealth: () -> Unit,
    onSettings: (SettingsSubject) -> Unit,
) {
    LaunchedEffect(webApp.chrome.settingsRequested) {
        webApp.chrome.settingsRequested?.let { subject ->
            when (subject) {
                SettingsSubject.MACHINES -> onMachines()
                SettingsSubject.HEALTH -> onHealth()
                SettingsSubject.ALL, SettingsSubject.WATCH, SettingsSubject.APP -> onSettings(subject)
            }
            webApp.chrome.settingsShown()
        }
    }
}

/** The page asked for the server screen (docs/app-host.md). */
@Composable
private fun OnServerRequest(
    webApp: WebAppHost,
    open: () -> Unit,
) {
    LaunchedEffect(webApp.chrome.serverRequested) {
        if (webApp.chrome.serverRequested) {
            open()
            webApp.chrome.serverShown()
        }
    }
}

@Composable
private fun Tabs(
    user: User,
    selected: Tab,
    home: Tab,
    webApp: WebAppHost,
    localNetwork: LocalNetworkAccess,
    onSelect: (Tab) -> Unit,
    onOpenProfiles: () -> Unit,
    onOpenWorkout: () -> Unit,
    onOpenSensors: () -> Unit,
    onOpenProbe: () -> Unit,
    onOpenServer: () -> Unit,
    onOpenTreadmill: () -> Unit,
    onOpenHealth: () -> Unit,
    onUsePhonePage: () -> Unit,
    onOpenOldWorkouts: () -> Unit,
) {
    val workoutVm: WorkoutViewModel = viewModel()
    val state by workoutVm.state.collectAsStateWithLifecycle()
    val sensor by workoutVm.sensorState.collectAsStateWithLifecycle()
    BackHandler(enabled = selected != home) { onSelect(home) }

    val startWorkout = {
        if (state.workout == null) workoutVm.startWorkout()
        onOpenWorkout()
    }
    // Home is the web tab exactly when there is a page to show.
    val showBar = showsBottomBar(home == Tab.WORKOUT, selected == Tab.WORKOUT, webApp.chrome.hasTabs)
    Scaffold(
        bottomBar = { if (showBar) TabBar(selected, onSelect) },
    ) { padding ->
        var modifier = Modifier.padding(padding)
        // The web page has to stay above the keyboard.
        if (selected == Tab.WORKOUT) modifier = modifier.consumeWindowInsets(padding).imePadding()
        Box(modifier) {
            when (selected) {
                Tab.WORKOUT ->
                    WebAppScreen(
                        host = webApp,
                        localNetwork = localNetwork,
                        onOpenServer = onOpenServer,
                        onUsePhonePage = onUsePhonePage,
                    )
                Tab.TODAY ->
                    HomeScreen(
                        user = user,
                        state = state,
                        sensor = sensor,
                        onOpenProfiles = onOpenProfiles,
                        onStartWorkout = startWorkout,
                        onResumeWorkout = onOpenWorkout,
                        onOpenHistory = { onSelect(Tab.HISTORY) },
                        onOpenSensors = onOpenSensors,
                    )
                Tab.HISTORY -> HistoryScreen(vm = workoutVm, onStartWorkout = startWorkout)
                Tab.MORE ->
                    MoreScreen(
                        onOpenProfiles = onOpenProfiles,
                        onOpenSensors = onOpenSensors,
                        onOpenProbe = onOpenProbe,
                        onOpenServer = onOpenServer,
                        onOpenTreadmill = onOpenTreadmill,
                        onOpenHealth = onOpenHealth,
                        onUsePhonePage = onUsePhonePage,
                        onOpenOldWorkouts = onOpenOldWorkouts,
                    )
            }
        }
    }
}

@Composable
private fun TabBar(
    selected: Tab,
    onSelect: (Tab) -> Unit,
) {
    val scheme = MaterialTheme.colorScheme
    Column {
        HorizontalDivider()
        NavigationBar(containerColor = scheme.background) {
            Tab.entries.forEach { t ->
                NavigationBarItem(
                    selected = t == selected,
                    onClick = { onSelect(t) },
                    icon = { Icon(t.icon, contentDescription = null) },
                    label = { Text(stringResource(t.label)) },
                    colors =
                        NavigationBarItemDefaults.colors(
                            selectedIconColor = scheme.onSurface,
                            selectedTextColor = scheme.onSurface,
                            unselectedIconColor = scheme.onSurfaceVariant,
                            unselectedTextColor = scheme.onSurfaceVariant,
                            indicatorColor = Color.Transparent,
                        ),
                )
            }
        }
    }
}
