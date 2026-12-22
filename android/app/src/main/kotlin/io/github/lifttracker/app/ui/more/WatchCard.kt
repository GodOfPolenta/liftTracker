// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.more

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Watch
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.R
import io.github.lifttracker.app.treadmill.blePermissions
import io.github.lifttracker.app.watch.WatchLinkState
import io.github.lifttracker.app.watch.watchStateText

/** The option "Use the watch during workouts" and the state of the link. */
@Composable
fun WatchCard() {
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
    Card(
        // With a permission missing a tap on the card asks again.
        onClick = { toggle(!enabled || state == WatchLinkState.NO_PERMISSION) },
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh),
    ) {
        ListItem(
            colors = ListItemDefaults.colors(containerColor = Color.Transparent),
            leadingContent = {
                Icon(Icons.Filled.Watch, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            },
            headlineContent = {
                Text(stringResource(R.string.watch_title), style = MaterialTheme.typography.titleMedium)
            },
            supportingContent = {
                val description = stringResource(R.string.watch_desc)
                Text("$description\n${stringResource(watchStateText(state))}")
            },
            trailingContent = { Switch(checked = enabled, onCheckedChange = toggle) },
        )
    }
}
