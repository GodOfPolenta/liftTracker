// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.more

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.R
import io.github.lifttracker.app.garmin.GarminState
import io.github.lifttracker.app.garmin.garminStateText
import io.github.lifttracker.app.ui.components.AppSwitch
import io.github.lifttracker.app.ui.components.SettingsRow
import io.github.lifttracker.app.ui.components.TextAction

/** The option "Use a Garmin watch", the state of the link and the question when a watch asks to connect. */
@Composable
fun GarminRow() {
    val context = LocalContext.current
    val link = remember { (context.applicationContext as LiftTrackerApplication).container.garmin }
    val enabled by link.enabled.collectAsStateWithLifecycle()
    val state by link.state.collectAsStateWithLifecycle()
    // The code of a question put aside without an answer; a tap on the row brings it back.
    var hidden by remember { mutableStateOf<String?>(null) }
    LifecycleResumeEffect(link) {
        link.refresh()
        onPauseOrDispose {}
    }
    // Turned on even when refused: only the notification is missing then.
    val permission =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { link.setEnabled(true) }
    val toggle = { on: Boolean ->
        val ask =
            on &&
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
        if (ask) permission.launch(Manifest.permission.POST_NOTIFICATIONS) else link.setEnabled(on)
    }
    val description = stringResource(R.string.garmin_desc)
    val stateText = if (enabled) "\n" + stringResource(garminStateText(state)) else ""
    val asking = (state as? GarminState.Asking)?.code
    SettingsRow(
        title = stringResource(R.string.garmin_title),
        description = description + stateText,
        onClick = { if (asking != null) hidden = null else toggle(!enabled) },
        trailing = { AppSwitch(checked = enabled, onCheckedChange = toggle) },
    )
    if (asking != null && asking != hidden) {
        GarminDialog(
            code = asking,
            onConnect = { link.allow(asking) },
            onBack = { link.refuse(asking) },
            onDismiss = { hidden = asking },
        )
    }
}

@Composable
private fun GarminDialog(
    code: String,
    onConnect: () -> Unit,
    onBack: () -> Unit,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.garmin_ask_title)) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(stringResource(R.string.garmin_ask_text))
                Text(
                    code,
                    style = MaterialTheme.typography.displayLarge,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = { TextAction(stringResource(R.string.garmin_connect), onClick = onConnect) },
        dismissButton = { TextAction(stringResource(R.string.garmin_back), onClick = onBack) },
    )
}
