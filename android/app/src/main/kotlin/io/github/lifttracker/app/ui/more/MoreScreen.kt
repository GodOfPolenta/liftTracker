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

/** The app's own settings: a tab, or a page over the web app when [onBack] is set. */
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
) {
    val rows: @Composable ColumnScope.() -> Unit = {
        ProfilesRow(onOpenProfiles)
        MoreItem(R.string.more_sensors, R.string.more_sensors_desc, onOpenSensors)
        WatchRow()
        GarminRow()
        PageRows(
            onOpenServer = onOpenServer,
            onUsePhonePage = onUsePhonePage,
            onOpenOldWorkouts = onOpenOldWorkouts,
        )
        MoreItem(R.string.health_title, R.string.more_health_desc, onOpenHealth)
        MoreItem(R.string.machine_any, R.string.more_treadmill_desc, onOpenTreadmill)
        TestModeRows()
        Version()
    }
    if (onBack == null) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            TabTitle(stringResource(R.string.more_title), Modifier.padding(horizontal = PageMargin))
            rows()
        }
    } else {
        PageScaffold(title = { Text(stringResource(R.string.settings_app_title)) }, onBack = onBack) { padding ->
            Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()), content = rows)
        }
    }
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
