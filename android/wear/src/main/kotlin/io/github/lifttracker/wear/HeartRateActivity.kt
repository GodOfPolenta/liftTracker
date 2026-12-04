// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text

class HeartRateActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContent { MaterialTheme { HeartRateScreen() } }
    }
}

private const val READ_HEART_RATE = "android.permission.health.READ_HEART_RATE"
private const val HEALTH_PERMISSION_SDK = 36

private val heartRatePermission =
    if (Build.VERSION.SDK_INT >= HEALTH_PERMISSION_SDK) READ_HEART_RATE else Manifest.permission.BODY_SENSORS

private val heartRatePermissions =
    arrayOf(
        Manifest.permission.BLUETOOTH_ADVERTISE,
        Manifest.permission.BLUETOOTH_CONNECT,
        Manifest.permission.POST_NOTIFICATIONS,
        heartRatePermission,
    )

private fun Context.granted(permission: String) =
    ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

@Composable
private fun HeartRateScreen() {
    val context = LocalContext.current
    val state by HeartRateStatus.state.collectAsStateWithLifecycle()
    val tryStart: () -> Unit = {
        val ready =
            context.granted(Manifest.permission.BLUETOOTH_ADVERTISE) &&
                context.granted(Manifest.permission.BLUETOOTH_CONNECT) &&
                context.granted(heartRatePermission)
        if (ready) {
            HeartRateService.start(context)
        } else {
            val message = context.getString(R.string.hr_error_permission)
            HeartRateStatus.update { it.copy(error = message) }
        }
    }
    val launcher =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { tryStart() }
    val start: () -> Unit = {
        val missing = heartRatePermissions.filter { !context.granted(it) }
        if (missing.isEmpty()) tryStart() else launcher.launch(missing.toTypedArray())
    }

    Column(
        modifier =
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp, vertical = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(stringResource(R.string.hr_app_name), style = MaterialTheme.typography.titleMedium)
        Text(
            state.bpm?.toString() ?: stringResource(R.string.hr_no_value),
            style = MaterialTheme.typography.displayMedium,
        )
        Text(stringResource(R.string.hr_bpm_unit), style = MaterialTheme.typography.bodySmall)
        Text(statusText(state), textAlign = TextAlign.Center)
        state.error?.let { Text(it, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center) }
        if (state.running) {
            Button(onClick = { HeartRateService.stop(context) }, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.hr_action_stop))
            }
        } else {
            Button(onClick = start, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.hr_action_start))
            }
        }
    }
}

@Composable
private fun statusText(state: HeartRateState): String =
    when {
        !state.running -> stringResource(R.string.hr_status_off)
        state.connectedCount > 0 -> stringResource(R.string.hr_status_connected, state.connectedCount)
        state.advertising -> stringResource(R.string.hr_status_waiting)
        else -> stringResource(R.string.hr_status_starting)
    }
