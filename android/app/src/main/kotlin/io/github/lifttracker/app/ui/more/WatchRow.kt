// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.more

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.R
import io.github.lifttracker.app.treadmill.blePermissions
import io.github.lifttracker.app.ui.components.AppSwitch
import io.github.lifttracker.app.ui.components.SettingsRow
import io.github.lifttracker.app.watch.WatchLinkState
import io.github.lifttracker.app.watch.watchStateText

/** The option "Use the watch during workouts" and the state of the link. */
@Composable
fun WatchRow() {
    val context = LocalContext.current
    val link = remember { (context.applicationContext as LiftTrackerApplication).container.watch }
    val enabled by link.enabled.collectAsStateWithLifecycle()
    val state by link.state.collectAsStateWithLifecycle()
    LifecycleResumeEffect(link) {
        link.refresh()
        onPauseOrDispose {}
    }
    // Turned on even when refused: the state then says what is missing.
    val permissions =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            link.setEnabled(true)
        }
    val toggle = { on: Boolean -> if (on) permissions.launch(blePermissions()) else link.setEnabled(false) }
    val description = stringResource(R.string.watch_desc)
    SettingsRow(
        title = stringResource(R.string.watch_title),
        description = "$description\n${stringResource(watchStateText(state))}",
        // With a permission missing a tap on the row asks again.
        onClick = { toggle(!enabled || state == WatchLinkState.NO_PERMISSION) },
        trailing = { AppSwitch(checked = enabled, onCheckedChange = toggle) },
    )
}
