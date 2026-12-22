// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import io.github.lifttracker.app.ui.AppNavigation
import io.github.lifttracker.app.ui.profiles.ProfilesViewModel
import io.github.lifttracker.app.ui.theme.LiftTrackerTheme

class MainActivity : ComponentActivity() {
    override fun onStart() {
        super.onStart()
        val container = (application as LiftTrackerApplication).container
        // Health Connect can only be read in the foreground; throttled inside.
        container.syncHealth(onlyIfDue = true)
        container.syncCardio()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val container = (application as LiftTrackerApplication).container
        setContent {
            LiftTrackerTheme {
                val vm: ProfilesViewModel =
                    viewModel(factory = viewModelFactory { initializer { ProfilesViewModel(container.profiles) } })
                val state by vm.state.collectAsStateWithLifecycle()
                if (state.loading) return@LiftTrackerTheme
                AppNavigation(
                    active = state.active,
                    profiles = state,
                    onCreateProfile = vm::create,
                    onSelectProfile = vm::select,
                    onDeleteProfile = vm::delete,
                )
            }
        }
    }
}
