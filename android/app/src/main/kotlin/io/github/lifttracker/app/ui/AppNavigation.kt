// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.FitnessCenter
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import io.github.lifttracker.app.R
import io.github.lifttracker.app.ui.health.HealthDataScreen
import io.github.lifttracker.app.ui.history.HistoryScreen
import io.github.lifttracker.app.ui.home.HomeScreen
import io.github.lifttracker.app.ui.more.MoreScreen
import io.github.lifttracker.app.ui.profiles.ProfilesScreen
import io.github.lifttracker.app.ui.profiles.ProfilesState
import io.github.lifttracker.app.ui.sensors.SensorsScreen
import io.github.lifttracker.app.ui.settings.ServerSettingsScreen
import io.github.lifttracker.app.ui.treadmill.TreadmillProbeScreen
import io.github.lifttracker.app.ui.treadmill.TreadmillScreen
import io.github.lifttracker.app.ui.web.WebAppScreen
import io.github.lifttracker.app.ui.workout.WorkoutScreen
import io.github.lifttracker.app.ui.workout.WorkoutViewModel
import io.github.lifttracker.app.web.WebAppHost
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
 * The first tab, the web app, is where the app starts when a server is configured.
 */
@Composable
fun AppNavigation(
    active: User?,
    profiles: ProfilesState,
    onCreateProfile: (name: String, locale: String) -> Unit,
    onSelectProfile: (String) -> Unit,
    onDeleteProfile: (String) -> Unit,
    webApp: WebAppHost,
    openWorkout: Boolean,
    onWorkoutOpened: () -> Unit,
) {
    val server by webApp.server.collectAsStateWithLifecycle()
    val home = if (server.config != null) Tab.WORKOUT else Tab.TODAY
    var tab by rememberSaveable { mutableIntStateOf(home.ordinal) }
    var showProfiles by rememberSaveable { mutableStateOf(false) }
    var showTreadmill by rememberSaveable { mutableStateOf(false) }
    var showProbe by rememberSaveable { mutableStateOf(false) }
    var showSensors by rememberSaveable { mutableStateOf(false) }
    var showServer by rememberSaveable { mutableStateOf(false) }
    var showWorkout by rememberSaveable { mutableStateOf(false) }
    var showHealth by rememberSaveable { mutableStateOf(false) }

    LaunchedEffect(openWorkout) {
        if (openWorkout) {
            showProfiles = false
            showTreadmill = false
            showProbe = false
            showSensors = false
            showServer = false
            showWorkout = false
            showHealth = false
            tab = Tab.WORKOUT.ordinal
            onWorkoutOpened()
        }
    }

    OnTreadmillRequest(webApp) {
        showProfiles = false
        showProbe = false
        showSensors = false
        showServer = false
        showWorkout = false
        showHealth = false
        showTreadmill = true
    }

    if (active == null || showProfiles) {
        if (active != null) BackHandler { showProfiles = false }
        ProfilesScreen(
            state = profiles,
            onCreate = onCreateProfile,
            onSelect = { id ->
                onSelectProfile(id)
                showProfiles = false
            },
            onDelete = onDeleteProfile,
            onDone = if (active != null) ({ showProfiles = false }) else null,
        )
        return
    }
    when {
        showServer -> ServerSettingsScreen(vm = viewModel(), onBack = { showServer = false })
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
                onBack = { showTreadmill = false },
                onOpenProbe = { showProbe = true },
                onSavedForWorkout = {
                    showTreadmill = false
                    tab = Tab.WORKOUT.ordinal
                    webApp.treadmillChanged()
                },
            )
        else ->
            Tabs(
                user = active,
                selected = Tab.entries[tab],
                home = home,
                webApp = webApp,
                onSelect = { tab = it.ordinal },
                onOpenProfiles = { showProfiles = true },
                onOpenWorkout = { showWorkout = true },
                onOpenSensors = { showSensors = true },
                onOpenServer = { showServer = true },
                onOpenTreadmill = {
                    webApp.treadmillOpenedByHand()
                    showTreadmill = true
                },
                onOpenHealth = { showHealth = true },
            )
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

@Composable
private fun Tabs(
    user: User,
    selected: Tab,
    home: Tab,
    webApp: WebAppHost,
    onSelect: (Tab) -> Unit,
    onOpenProfiles: () -> Unit,
    onOpenWorkout: () -> Unit,
    onOpenSensors: () -> Unit,
    onOpenServer: () -> Unit,
    onOpenTreadmill: () -> Unit,
    onOpenHealth: () -> Unit,
) {
    val workoutVm: WorkoutViewModel = viewModel()
    val state by workoutVm.state.collectAsStateWithLifecycle()
    val sensor by workoutVm.sensorState.collectAsStateWithLifecycle()
    BackHandler(enabled = selected != home) { onSelect(home) }

    val startWorkout = {
        if (state.workout == null) workoutVm.startWorkout()
        onOpenWorkout()
    }
    Scaffold(
        bottomBar = {
            NavigationBar {
                Tab.entries.forEach { t ->
                    NavigationBarItem(
                        selected = t == selected,
                        onClick = { onSelect(t) },
                        icon = { Icon(t.icon, contentDescription = null) },
                        label = { Text(stringResource(t.label)) },
                    )
                }
            }
        },
    ) { padding ->
        var modifier = Modifier.padding(padding)
        // The web page has to stay above the keyboard.
        if (selected == Tab.WORKOUT) modifier = modifier.consumeWindowInsets(padding).imePadding()
        Box(modifier) {
            when (selected) {
                Tab.WORKOUT -> WebAppScreen(host = webApp, onOpenServer = onOpenServer)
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
                        onOpenServer = onOpenServer,
                        onOpenTreadmill = onOpenTreadmill,
                        onOpenHealth = onOpenHealth,
                    )
            }
        }
    }
}
