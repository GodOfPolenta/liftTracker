// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.web

import android.view.ViewGroup
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.R
import io.github.lifttracker.app.network.LocalNetworkAccess
import io.github.lifttracker.app.ui.components.AppSettingsButton
import io.github.lifttracker.app.ui.components.PrimaryButton
import io.github.lifttracker.app.ui.components.SecondaryButton
import io.github.lifttracker.app.ui.components.rememberBlocked
import io.github.lifttracker.app.web.WebAppHost
import kotlinx.coroutines.launch

/** The Workout tab: the web app of the configured server, or the one inside the app (docs/app-host.md). */
@Composable
fun WebAppScreen(
    host: WebAppHost,
    localNetwork: LocalNetworkAccess,
    onOpenServer: () -> Unit,
    onUsePhonePage: () -> Unit,
) {
    val snapshot by host.server.collectAsStateWithLifecycle()
    val url = snapshot.pageUrl
    // The config too: a new token reaches a page at the same address.
    LaunchedEffect(snapshot.config, url) {
        if (url == null) {
            host.close()
        } else {
            // The page first, so that it opens offline at once.
            host.open(url)
            if (!snapshot.showsPhonePage && localNetwork.ask(url, onlyOnce = true)) host.retry()
            // Only now: Android cancels a second question asked at the same time.
            host.askNotificationPermission()
        }
    }
    if (url == null) {
        // A first server typed wrong and removed must not leave only the app's own pages.
        Message(R.string.web_no_server, R.string.web_open_settings, onOpenServer) {
            if (host.hasPage) SecondaryButton(stringResource(R.string.welcome_phone), onClick = onUsePhonePage)
        }
        return
    }
    if (host.failed) {
        Failure(host, localNetwork, url, snapshot.showsPhonePage)
        return
    }
    BackHandler(enabled = host.canGoBack, onBack = host::goBack)
    ResizeForKeyboard()
    host.webView?.let { view ->
        key(view) {
            AndroidView(
                factory = {
                    (view.parent as? ViewGroup)?.removeView(view)
                    view
                },
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

@Composable
private fun Failure(
    host: WebAppHost,
    localNetwork: LocalNetworkAccess,
    url: String,
    phonePage: Boolean,
) {
    val scope = rememberCoroutineScope()
    val blocked = rememberBlocked(localNetwork, url, failed = !phonePage)
    val error =
        when {
            phonePage -> R.string.web_error_phone
            blocked -> R.string.local_network_blocked
            else -> R.string.web_error
        }
    val retry: () -> Unit = {
        scope.launch {
            if (!phonePage) localNetwork.ask(url)
            host.retry()
        }
    }
    Message(error, R.string.web_retry, retry) {
        if (blocked) AppSettingsButton()
    }
}

/** While the page is shown the keyboard shrinks it instead of panning the window over it. */
@Composable
private fun ResizeForKeyboard() {
    val window = LocalActivity.current?.window ?: return
    DisposableEffect(window) {
        val previous = window.attributes.softInputMode
        @Suppress("DEPRECATION")
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        onDispose { window.setSoftInputMode(previous) }
    }
}

@Composable
private fun Message(
    text: Int,
    action: Int,
    onAction: () -> Unit,
    more: @Composable () -> Unit = {},
) {
    Column(
        modifier = Modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(stringResource(text), style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center)
        PrimaryButton(stringResource(action), onAction)
        more()
    }
}
