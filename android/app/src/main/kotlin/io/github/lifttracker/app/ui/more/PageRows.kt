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

/** The profiles are of the app's own pages: the page inside the app has one person. */
@Composable
fun ProfilesRow(onOpenProfiles: () -> Unit) {
    val context = LocalContext.current
    val store = remember { (context.applicationContext as LiftTrackerApplication).container.sync }
    val snapshot by store.snapshot.collectAsStateWithLifecycle()
    if (snapshot.showsPhonePage) return
    SettingsRow(
        stringResource(R.string.profiles_title),
        stringResource(R.string.more_profiles_desc),
        onClick = onOpenProfiles,
    )
}

/** The server; and, for who still uses the app's own pages, the way to the new app on this phone. */
@Composable
fun PageRows(
    onOpenServer: () -> Unit,
    onUsePhonePage: () -> Unit,
) {
    val context = LocalContext.current
    val store = remember { (context.applicationContext as LiftTrackerApplication).container.sync }
    val snapshot by store.snapshot.collectAsStateWithLifecycle()
    if (store.hasPage && snapshot.pageUrl == null) {
        SettingsRow(
            stringResource(R.string.more_phone_page),
            stringResource(R.string.more_phone_page_desc),
            onClick = onUsePhonePage,
        )
    }
    val description = if (snapshot.showsPhonePage) R.string.more_server_phone_desc else R.string.more_server_desc
    SettingsRow(stringResource(R.string.server_title), stringResource(description), onClick = onOpenServer)
}
