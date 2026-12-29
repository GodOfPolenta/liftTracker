// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.components

import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import io.github.lifttracker.app.R
import io.github.lifttracker.app.network.LocalNetworkAccess
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** True when [url] [failed] to answer because of the missing permission; looked at again on resume. */
@Composable
fun rememberBlocked(
    access: LocalNetworkAccess,
    url: String,
    failed: Boolean,
): Boolean {
    var resumes by remember { mutableIntStateOf(0) }
    var blocked by remember { mutableStateOf(false) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { resumes++ }
    LaunchedEffect(access, url, failed, resumes) { blocked = failed && access.blocks(url) }
    return failed && blocked
}

/** Runs an action after the question for the server's address, if one is due; taps meanwhile do nothing. */
@Composable
fun rememberAskFirst(access: LocalNetworkAccess): (url: String, action: () -> Unit) -> Unit {
    val scope = rememberCoroutineScope()
    var running by remember { mutableStateOf<Job?>(null) }
    return { url, action ->
        if (running?.isActive != true) {
            running =
                scope.launch {
                    access.ask(url)
                    action()
                }
        }
    }
}

/** What to do about it, in place of "unreachable". */
@Composable
fun LocalNetworkNotice() {
    Text(stringResource(R.string.local_network_blocked), color = MaterialTheme.colorScheme.error)
    AppSettingsButton()
}

/** The system's page of this app, where permissions are changed. */
@Composable
fun AppSettingsButton() {
    val context = LocalContext.current
    SecondaryButton(
        stringResource(R.string.local_network_settings),
        onClick = {
            val app = Uri.fromParts("package", context.packageName, null)
            context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app))
        },
    )
}
