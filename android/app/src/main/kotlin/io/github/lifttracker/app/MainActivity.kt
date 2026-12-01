// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import io.github.lifttracker.app.ui.home.HomeScreen
import io.github.lifttracker.app.ui.profiles.ProfilesScreen
import io.github.lifttracker.app.ui.profiles.ProfilesViewModel
import io.github.lifttracker.app.ui.sensors.SensorsScreen
import io.github.lifttracker.app.ui.settings.ServerSettingsScreen
import io.github.lifttracker.app.ui.theme.LiftTrackerTheme
import io.github.lifttracker.app.ui.treadmill.TreadmillProbeScreen
import io.github.lifttracker.app.ui.workout.WorkoutScreen

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val container = (application as LiftTrackerApplication).container
        setContent {
            LiftTrackerTheme {
                val vm: ProfilesViewModel =
                    viewModel(factory = viewModelFactory { initializer { ProfilesViewModel(container.profiles) } })
                val state by vm.state.collectAsStateWithLifecycle()
                var showProfiles by rememberSaveable { mutableStateOf(false) }
                var showTreadmill by rememberSaveable { mutableStateOf(false) }
                var showSensors by rememberSaveable { mutableStateOf(false) }
                var showServer by rememberSaveable { mutableStateOf(false) }
                var showWorkout by rememberSaveable { mutableStateOf(false) }
                val active = state.active

                if (state.loading) return@LiftTrackerTheme
                if (active == null || showProfiles) {
                    ProfilesScreen(
                        state = state,
                        onCreate = vm::create,
                        onSelect = { id ->
                            vm.select(id)
                            showProfiles = false
                        },
                        onDelete = vm::delete,
                        onDone = if (active != null) ({ showProfiles = false }) else null,
                    )
                } else if (showServer) {
                    ServerSettingsScreen(vm = viewModel(), onBack = { showServer = false })
                } else if (showSensors) {
                    SensorsScreen(vm = viewModel(), onBack = { showSensors = false })
                } else if (showWorkout) {
                    WorkoutScreen(
                        vm = viewModel(),
                        onBack = { showWorkout = false },
                        onOpenSensors = { showSensors = true },
                        onOpenServer = { showServer = true },
                    )
                } else if (showTreadmill) {
                    TreadmillProbeScreen(vm = viewModel(), onBack = { showTreadmill = false })
                } else {
                    HomeScreen(
                        user = active,
                        onOpenProfiles = { showProfiles = true },
                        onOpenTreadmill = { showTreadmill = true },
                        onOpenSensors = { showSensors = true },
                        onOpenWorkout = { showWorkout = true },
                        onOpenServer = { showServer = true },
                    )
                }
            }
        }
    }
}
