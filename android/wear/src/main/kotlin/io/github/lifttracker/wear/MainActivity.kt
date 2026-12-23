// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.Manifest
import android.content.pm.PackageManager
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
import io.github.lifttracker.core.sensor.RoleCode

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { LiftTrackerWearTheme { SensorScreen() } }
    }

    override fun onResume() {
        super.onResume()
        // Keep the screen on while the app is open, so the counters can be watched.
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
}

private val permissions =
    arrayOf(
        Manifest.permission.BLUETOOTH_ADVERTISE,
        Manifest.permission.BLUETOOTH_CONNECT,
        Manifest.permission.POST_NOTIFICATIONS,
    )

@Composable
private fun SensorScreen() {
    val context = LocalContext.current
    val state by WatchStatus.state.collectAsStateWithLifecycle()
    val launcher =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
            val bluetoothOk =
                granted[Manifest.permission.BLUETOOTH_ADVERTISE] == true &&
                    granted[Manifest.permission.BLUETOOTH_CONNECT] == true
            if (bluetoothOk) WatchSensorService.start(context)
        }
    val start: () -> Unit = {
        val missing =
            permissions.filter { ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED }
        if (missing.isEmpty()) {
            WatchSensorService.start(context)
        } else {
            launcher.launch(missing.toTypedArray())
        }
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
        Text(stringResource(R.string.app_name), style = MaterialTheme.typography.titleMedium)
        if (state.name.isNotEmpty()) Text(state.name, style = MaterialTheme.typography.bodySmall)
        Text(statusText(state), textAlign = TextAlign.Center)
        if (state.streaming) {
            Text(stringResource(R.string.samples_sent, state.samplesSent), style = MaterialTheme.typography.bodySmall)
            Text(stringResource(R.string.samples_dropped, state.dropped), style = MaterialTheme.typography.bodySmall)
        }
        if (state.running) {
            Text(
                stringResource(if (state.role == RoleCode.RIGHT_WRIST) R.string.role_right else R.string.role_left),
                style = MaterialTheme.typography.bodySmall,
            )
        }
        state.error?.let { Text(it, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center) }
        if (state.running) {
            Button(onClick = { WatchSensorService.stop(context) }, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.action_stop))
            }
        } else {
            Button(onClick = start, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.action_start)) }
        }
    }
}

@Composable
private fun statusText(state: WatchState): String =
    when {
        !state.running -> stringResource(R.string.status_off)
        state.streaming -> stringResource(R.string.status_streaming, state.rateHz)
        state.connected -> stringResource(R.string.status_connected)
        state.advertising -> stringResource(R.string.status_advertising)
        else -> stringResource(R.string.status_starting)
    }
