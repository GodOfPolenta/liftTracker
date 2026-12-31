// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.more

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.R
import io.github.lifttracker.app.ui.components.SettingsRow

/** The profiles are of the app's own pages: the page inside the app has one person, unless older workouts are there. */
@Composable
fun ProfilesRow(onOpenProfiles: () -> Unit) {
    val context = LocalContext.current
    val container = remember { (context.applicationContext as LiftTrackerApplication).container }
    val snapshot by container.sync.snapshot.collectAsStateWithLifecycle()
    val hasWorkouts by remember { container.workouts.hasWorkouts() }.collectAsStateWithLifecycle(false)
    if (snapshot.showsPhonePage && !hasWorkouts) return
    SettingsRow(
        stringResource(R.string.profiles_title),
        stringResource(R.string.more_profiles_desc),
        onClick = onOpenProfiles,
    )
}

/** What goes with the app's own pages giving way to the web app, and the server unless [onOpenServer] is null. */
@Composable
fun PageRows(
    onOpenServer: (() -> Unit)?,
    onUsePhonePage: () -> Unit,
    onOpenOldWorkouts: () -> Unit,
) {
    val context = LocalContext.current
    val container = remember { (context.applicationContext as LiftTrackerApplication).container }
    val store = container.sync
    val snapshot by store.snapshot.collectAsStateWithLifecycle()
    val hasWorkouts by remember { container.workouts.hasWorkouts() }.collectAsStateWithLifecycle(false)
    // Without a page they are the History tab.
    if (snapshot.pageUrl != null && hasWorkouts) {
        SettingsRow(
            stringResource(R.string.old_workouts_title),
            stringResource(R.string.old_workouts_desc),
            onClick = onOpenOldWorkouts,
        )
    }
    if (store.hasPage && snapshot.pageUrl == null) {
        SettingsRow(
            stringResource(R.string.more_phone_page),
            stringResource(R.string.more_phone_page_desc),
            onClick = onUsePhonePage,
        )
    }
    if (onOpenServer == null) return
    val description = if (snapshot.showsPhonePage) R.string.more_server_phone_desc else R.string.more_server_desc
    SettingsRow(stringResource(R.string.server_title), stringResource(description), onClick = onOpenServer)
}
