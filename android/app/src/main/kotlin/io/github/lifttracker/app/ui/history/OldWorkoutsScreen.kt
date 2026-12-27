// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.history

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.R
import io.github.lifttracker.app.ui.components.BottomBar
import io.github.lifttracker.app.ui.components.PageScaffold
import io.github.lifttracker.app.ui.components.PrimaryButton
import io.github.lifttracker.app.ui.workout.WorkoutViewModel

/** The workouts of the app's own pages, still there once a page took their place. */
@Composable
fun OldWorkoutsScreen(
    vm: WorkoutViewModel,
    onBack: () -> Unit,
    onResume: () -> Unit,
) {
    val state by vm.state.collectAsStateWithLifecycle()
    BackHandler(onBack = onBack)
    PageScaffold(
        title = { Text(stringResource(R.string.old_workouts_title)) },
        onBack = onBack,
        bottomBar = {
            if (state.workout != null) {
                BottomBar { PrimaryButton(stringResource(R.string.old_workouts_resume), onClick = onResume) }
            }
        },
    ) { padding ->
        Box(Modifier.padding(padding)) { HistoryScreen(vm = vm, onStartWorkout = null, showTitle = false) }
    }
}
