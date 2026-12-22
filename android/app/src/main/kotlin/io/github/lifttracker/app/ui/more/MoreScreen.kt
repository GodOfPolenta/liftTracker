// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.more

import android.content.Context
import android.content.pm.PackageManager
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.DirectionsRun
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Cloud
import androidx.compose.material.icons.filled.MonitorHeart
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.Watch
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.github.lifttracker.app.R

@Composable
fun MoreScreen(
    onOpenProfiles: () -> Unit,
    onOpenSensors: () -> Unit,
    onOpenServer: () -> Unit,
    onOpenTreadmill: () -> Unit,
    onOpenHealth: () -> Unit,
) {
    val context = LocalContext.current
    val version = remember { appVersion(context) }
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            stringResource(R.string.more_title),
            style = MaterialTheme.typography.headlineMedium,
            modifier = Modifier.padding(top = 8.dp),
        )
        MoreItem(Icons.Filled.People, R.string.profiles_title, R.string.more_profiles_desc, onOpenProfiles)
        MoreItem(Icons.Filled.Watch, R.string.more_sensors, R.string.more_sensors_desc, onOpenSensors)
        WatchCard()
        MoreItem(Icons.Filled.Cloud, R.string.server_title, R.string.more_server_desc, onOpenServer)
        MoreItem(Icons.Filled.MonitorHeart, R.string.health_title, R.string.more_health_desc, onOpenHealth)
        MoreItem(
            Icons.AutoMirrored.Filled.DirectionsRun,
            R.string.treadmill_record_title,
            R.string.more_treadmill_desc,
            onOpenTreadmill,
        )
        Text(
            stringResource(R.string.more_version, version),
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp),
        )
    }
}

@Composable
private fun MoreItem(
    icon: ImageVector,
    title: Int,
    description: Int,
    onClick: () -> Unit,
) {
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh),
    ) {
        ListItem(
            colors = ListItemDefaults.colors(containerColor = Color.Transparent),
            leadingContent = { Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary) },
            headlineContent = { Text(stringResource(title), style = MaterialTheme.typography.titleMedium) },
            supportingContent = { Text(stringResource(description)) },
            trailingContent = {
                Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null)
            },
        )
    }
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
