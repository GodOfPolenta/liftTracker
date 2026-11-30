// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.treadmill

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.R
import io.github.lifttracker.core.ftms.TreadmillData
import java.util.Locale

private const val MPS_TO_KMH = 3.6
private const val SECONDS_PER_MINUTE = 60
private const val SHOWN_LOG_LINES = 60

private fun blePermissions(): Array<String> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
    } else {
        arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
    }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TreadmillProbeScreen(
    vm: TreadmillProbeViewModel,
    onBack: () -> Unit,
) {
    val state by vm.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val permissionLauncher =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
            if (granted.values.all { it }) vm.startScan()
        }
    val startScan = {
        val missing =
            blePermissions().filter {
                ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED
            }
        if (missing.isEmpty()) vm.startScan() else permissionLauncher.launch(missing.toTypedArray())
    }
    val share = {
        val intent =
            Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, vm.report())
            }
        context.startActivity(Intent.createChooser(intent, null))
    }
    val leave = {
        vm.stopScan()
        vm.disconnect()
        onBack()
    }
    BackHandler(onBack = leave)

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.treadmill_title)) },
                navigationIcon = {
                    IconButton(onClick = leave) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = stringResource(R.string.action_back),
                        )
                    }
                },
                actions = {
                    IconButton(onClick = share) {
                        Icon(Icons.Filled.Share, contentDescription = stringResource(R.string.treadmill_share))
                    }
                },
            )
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier.padding(padding).fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item {
                Column(
                    modifier = Modifier.padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(stringResource(R.string.treadmill_intro), style = MaterialTheme.typography.bodyMedium)
                    state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                    Actions(state.phase, startScan, vm::stopScan, vm::disconnect)
                    if (state.phase == ProbePhase.SCANNING || state.phase == ProbePhase.CONNECTING) {
                        LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                    }
                }
            }
            if (state.phase == ProbePhase.CONNECTED) {
                if (state.hasControlPoint) item { ControlSection(state, vm) }
                connectedContent(state)
            } else {
                deviceList(state.devices, vm::connect)
            }
            logContent(state.log)
        }
    }
}

@Composable
private fun Actions(
    phase: ProbePhase,
    onScan: () -> Unit,
    onStop: () -> Unit,
    onDisconnect: () -> Unit,
) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        when (phase) {
            ProbePhase.IDLE -> {
                Button(onClick = onScan) { Text(stringResource(R.string.treadmill_scan)) }
            }

            ProbePhase.SCANNING -> {
                OutlinedButton(onClick = onStop) { Text(stringResource(R.string.treadmill_stop)) }
            }

            ProbePhase.CONNECTING, ProbePhase.CONNECTED -> {
                OutlinedButton(onClick = onDisconnect) { Text(stringResource(R.string.treadmill_disconnect)) }
            }
        }
    }
}

private fun LazyListScope.deviceList(
    devices: List<FoundDevice>,
    onConnect: (FoundDevice) -> Unit,
) {
    items(devices, key = { it.id }) { d ->
        ListItem(
            modifier = Modifier.fillMaxWidth().clickable { onConnect(d) },
            headlineContent = { Text(d.name ?: d.id) },
            supportingContent = { Text("${d.id} · ${d.rssi} dBm") },
            trailingContent = { if (d.advertisesFtms) Text(stringResource(R.string.treadmill_ftms_badge)) },
        )
    }
}

private fun LazyListScope.connectedContent(state: ProbeState) {
    item {
        Section(stringResource(R.string.treadmill_live, state.deviceName ?: "")) {
            LiveValues(state.live, state.notifications)
            state.liveRaw?.let { Mono(it) }
        }
    }
    item {
        Section(stringResource(R.string.treadmill_features)) {
            val f = state.features
            if (f == null) {
                Text(stringResource(R.string.treadmill_not_available))
            } else {
                Text(f.features.joinToString { it.name.lowercase() })
                Text(stringResource(R.string.treadmill_targets, f.targetSettings.joinToString { it.name.lowercase() }))
            }
            state.speedRange?.let {
                Text(
                    stringResource(
                        R.string.treadmill_speed_range,
                        fmt(it.minMps * MPS_TO_KMH),
                        fmt(it.maxMps * MPS_TO_KMH),
                        fmt(it.incrementMps * MPS_TO_KMH),
                    ),
                )
            }
            state.inclinationRange?.let {
                Text(
                    stringResource(
                        R.string.treadmill_incline_range,
                        fmt(it.minPercent),
                        fmt(it.maxPercent),
                        fmt(it.incrementPercent),
                    ),
                )
            }
        }
    }
    item {
        Section(stringResource(R.string.treadmill_services)) {
            state.services.forEach { s ->
                Text(s.name ?: s.uuid, style = MaterialTheme.typography.titleSmall)
                s.characteristics.forEach { c -> Mono("  ${c.name ?: c.uuid} [${c.properties}]") }
            }
        }
    }
}

@Composable
private fun ControlSection(
    state: ProbeState,
    vm: TreadmillProbeViewModel,
) {
    Section(stringResource(R.string.treadmill_control)) {
        Text(stringResource(R.string.treadmill_control_warning), color = MaterialTheme.colorScheme.error)
        Button(onClick = vm::stopBelt, modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.treadmill_stop_belt))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = vm::requestControl) { Text(stringResource(R.string.treadmill_request_control)) }
            OutlinedButton(onClick = vm::startBelt, enabled = state.controlGranted) {
                Text(stringResource(R.string.treadmill_start_belt))
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { vm.changeSpeed(-0.5) }, enabled = state.controlGranted) { Text("− 0.5 km/h") }
            OutlinedButton(onClick = { vm.changeSpeed(0.5) }, enabled = state.controlGranted) { Text("+ 0.5 km/h") }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { vm.changeIncline(-1.0) }, enabled = state.controlGranted) { Text("− 1 %") }
            OutlinedButton(onClick = { vm.changeIncline(1.0) }, enabled = state.controlGranted) { Text("+ 1 %") }
        }
        Text(stringResource(R.string.treadmill_speed_test_hint))
        OutlinedButton(
            onClick = vm::runSpeedTest,
            enabled = state.controlGranted && !state.speedTestRunning,
            modifier = Modifier.fillMaxWidth(),
        ) {
            val label =
                if (state.speedTestRunning) R.string.treadmill_speed_test_running else R.string.treadmill_speed_test
            Text(stringResource(label))
        }
        state.targetSpeedMps?.let { Text(stringResource(R.string.treadmill_target_speed, fmt(it * MPS_TO_KMH))) }
        state.targetInclinePercent?.let { Text(stringResource(R.string.treadmill_target_incline, fmt(it))) }
        Text(stringResource(R.string.treadmill_control_response, state.lastControlResponse ?: "-"))
    }
}

@Composable
private fun LiveValues(
    live: TreadmillData?,
    notifications: Int,
) {
    Text(stringResource(R.string.treadmill_notifications, notifications))
    if (live == null) return
    live.speedMps?.let { Text(stringResource(R.string.treadmill_speed, fmt(it * MPS_TO_KMH))) }
    live.totalDistanceM?.let { Text(stringResource(R.string.treadmill_distance, it)) }
    live.inclinationPercent?.let { Text(stringResource(R.string.treadmill_incline, fmt(it))) }
    live.elapsedTimeS?.let {
        Text(
            stringResource(
                R.string.treadmill_elapsed,
                "%d:%02d".format(it / SECONDS_PER_MINUTE, it % SECONDS_PER_MINUTE),
            ),
        )
    }
    live.totalEnergyKcal?.let { Text(stringResource(R.string.treadmill_energy, it)) }
    live.heartRateBpm?.let { Text(stringResource(R.string.treadmill_heart_rate, it)) }
}

private fun LazyListScope.logContent(log: List<String>) {
    item {
        Section(stringResource(R.string.treadmill_log)) {
            log.takeLast(SHOWN_LOG_LINES).asReversed().forEach { Mono(it) }
        }
    }
}

@Composable
private fun Section(
    title: String,
    content: @Composable () -> Unit,
) {
    Card(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            content()
        }
    }
}

@Composable
private fun Mono(text: String) {
    Text(text, fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.bodySmall)
}

private fun fmt(value: Double) = String.format(Locale.getDefault(), "%.1f", value)
