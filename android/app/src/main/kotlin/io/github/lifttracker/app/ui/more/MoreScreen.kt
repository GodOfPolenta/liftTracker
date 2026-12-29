// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.more

import android.content.Context
import android.content.pm.PackageManager
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.github.lifttracker.app.R
import io.github.lifttracker.app.ui.components.PageMargin
import io.github.lifttracker.app.ui.components.PageScaffold
import io.github.lifttracker.app.ui.components.SettingsRow
import io.github.lifttracker.app.ui.components.TabTitle
import io.github.lifttracker.app.web.SettingsSubject

/** The app's own settings: a tab, or a page over the web app when [onBack] is set, whole or one [part] of it. */
@Composable
fun MoreScreen(
    onOpenProfiles: () -> Unit,
    onOpenSensors: () -> Unit,
    onOpenServer: () -> Unit,
    onOpenTreadmill: () -> Unit,
    onOpenHealth: () -> Unit,
    onUsePhonePage: () -> Unit,
    onOpenOldWorkouts: () -> Unit,
    onBack: (() -> Unit)? = null,
    part: SettingsSubject = SettingsSubject.ALL,
) {
    val watchRows: @Composable () -> Unit = {
        MoreItem(R.string.more_sensors, R.string.more_sensors_desc, onOpenSensors)
        WatchRow()
        GarminRow()
    }
    // The page has its own way to the server.
    val pageRows: @Composable (openServer: (() -> Unit)?) -> Unit = {
        PageRows(onOpenServer = it, onUsePhonePage = onUsePhonePage, onOpenOldWorkouts = onOpenOldWorkouts)
    }
    val rows: @Composable ColumnScope.() -> Unit = {
        when (part) {
            SettingsSubject.WATCH -> watchRows()
            SettingsSubject.APP -> {
                ProfilesRow(onOpenProfiles)
                pageRows(null)
                TestModeRows()
                Version()
            }
            // Machines and health are screens of their own: they are never a part of this page.
            SettingsSubject.ALL, SettingsSubject.MACHINES, SettingsSubject.HEALTH -> {
                ProfilesRow(onOpenProfiles)
                watchRows()
                pageRows(onOpenServer)
                MoreItem(R.string.health_title, R.string.more_health_desc, onOpenHealth)
                MoreItem(R.string.machine_any, R.string.more_treadmill_desc, onOpenTreadmill)
                TestModeRows()
                Version()
            }
        }
    }
    if (onBack == null) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            TabTitle(stringResource(R.string.more_title), Modifier.padding(horizontal = PageMargin))
            rows()
        }
    } else {
        PageScaffold(title = { Text(stringResource(partTitle(part))) }, onBack = onBack) { padding ->
            Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()), content = rows)
        }
    }
}

private fun partTitle(part: SettingsSubject): Int =
    when (part) {
        SettingsSubject.WATCH -> R.string.settings_watch_title
        SettingsSubject.APP -> R.string.settings_phone_title
        SettingsSubject.ALL, SettingsSubject.MACHINES, SettingsSubject.HEALTH -> R.string.settings_app_title
    }

@Composable
private fun MoreItem(
    title: Int,
    description: Int,
    onClick: () -> Unit,
) {
    SettingsRow(stringResource(title), stringResource(description), onClick = onClick)
}

@Composable
private fun Version() {
    val context = LocalContext.current
    val version = remember { appVersion(context) }
    Text(
        stringResource(R.string.more_version, version),
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.fillMaxWidth().padding(horizontal = PageMargin, vertical = 16.dp),
    )
}

@Suppress("DEPRECATION")
private fun appVersion(context: Context): String =
    try {
        context.packageManager
            .getPackageInfo(context.packageName, 0)
            .versionName
            .orEmpty()
    } catch (_: PackageManager.NameNotFoundException) {
        ""
    }
