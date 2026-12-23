// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.sensors

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CloudUpload
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.R
import io.github.lifttracker.app.sensor.FoundSensor
import io.github.lifttracker.app.sensor.SavedRecording
import io.github.lifttracker.app.sensor.SessionPhase
import io.github.lifttracker.app.sensor.SessionState
import io.github.lifttracker.app.sync.SyncSnapshot
import io.github.lifttracker.app.ui.components.AppTextField
import io.github.lifttracker.app.ui.components.Busy
import io.github.lifttracker.app.ui.components.ChoiceButton
import io.github.lifttracker.app.ui.components.PageMargin
import io.github.lifttracker.app.ui.components.PageScaffold
import io.github.lifttracker.app.ui.components.Panel
import io.github.lifttracker.app.ui.components.PrimaryButton
import io.github.lifttracker.app.ui.components.SecondaryButton
import io.github.lifttracker.app.ui.components.SettingsRow
import io.github.lifttracker.app.ui.components.uploadErrorText
import io.github.lifttracker.app.ui.theme.extraColors
import io.github.lifttracker.app.ui.theme.tabular
import io.github.lifttracker.core.sensor.DeviceKind
import io.github.lifttracker.core.sensor.RoleCode
import io.github.lifttracker.core.sync.RecordingUploadState
import io.github.lifttracker.core.sync.UploadRules

private const val CHART_MAX_G = 4f
private const val CHART_MAX_RAD_S = 10f
private const val SECONDS_PER_MINUTE = 60
private const val GRID_ALPHA = 0.3f

private fun blePermissions(): Array<String> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
    } else {
        arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
    }

@Composable
fun SensorsScreen(
    vm: SensorSessionViewModel,
    onBack: () -> Unit,
) {
    val state by vm.state.collectAsStateWithLifecycle()
    val uploads by vm.uploads.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val launcher =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
            if (granted.values.all { it }) vm.startScan()
        }
    val startScan: () -> Unit = {
        val missing =
            blePermissions().filter {
                ContextCompat.checkSelfPermission(context, it) !=
                    PackageManager.PERMISSION_GRANTED
            }
        if (missing.isEmpty()) {
            vm.startScan()
        } else {
            launcher.launch(missing.toTypedArray())
        }
    }
    val share: (SavedRecording) -> Unit = { recording ->
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", recording.file)
        val intent =
            Intent(Intent.ACTION_SEND).apply {
                type = "application/zip"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        context.startActivity(Intent.createChooser(intent, null))
    }
    val recording = state.phase == SessionPhase.RECORDING
    val leave = {
        if (!recording) {
            vm.stopScan()
            onBack()
        }
    }
    BackHandler(onBack = leave)

    PageScaffold(
        title = { Text(stringResource(R.string.sensors_title)) },
        onBack = leave,
        backEnabled = !recording,
    ) { padding ->
        LazyColumn(
            modifier = Modifier.padding(padding).fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item {
                Column(Modifier.padding(horizontal = PageMargin), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        stringResource(R.string.sensors_intro),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                    when (state.phase) {
                        SessionPhase.IDLE -> {
                            PrimaryButton(stringResource(R.string.treadmill_scan), startScan)
                        }

                        SessionPhase.SCANNING -> {
                            SecondaryButton(
                                stringResource(R.string.treadmill_stop),
                                onClick = vm::stopScan,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Busy()
                        }

                        SessionPhase.CONNECTING, SessionPhase.SAVING -> {
                            Busy()
                        }

                        else -> {
                            Unit
                        }
                    }
                }
            }
            when (state.phase) {
                SessionPhase.IDLE, SessionPhase.SCANNING -> {
                    foundList(state.found, vm::connect)
                }

                SessionPhase.CONNECTED, SessionPhase.RECORDING, SessionPhase.SAVING -> {
                    item { SensorCard(state, vm) }
                    item { RecordingCard(state, vm) }
                }

                else -> {
                    Unit
                }
            }
            recordingsList(state.recordings, uploads, share, vm::send, vm::sendAllNotSent, vm::deleteRecording)
        }
    }
}

private fun LazyListScope.foundList(
    found: List<FoundSensor>,
    onConnect: (FoundSensor) -> Unit,
) {
    items(found, key = { it.id }) { s ->
        SettingsRow(
            title = s.label,
            description = "${s.id} · ${s.rssi} dBm",
            onClick = { onConnect(s) },
        )
    }
}

@Composable
private fun SensorCard(
    state: SessionState,
    vm: SensorSessionViewModel,
) {
    Section(state.sensorName.orEmpty()) {
        val status = state.status
        val kind =
            stringResource(
                if (status?.deviceKind ==
                    DeviceKind.WATCH
                ) {
                    R.string.sensors_kind_watch
                } else {
                    R.string.sensors_kind_esp32
                },
            )
        Text(kind)
        status?.let { Text(stringResource(R.string.sensors_battery, it.batteryMv)) }
        state.config?.let { Text(stringResource(R.string.sensors_rate, it.rateHz)) }
        state.bestRttMs?.let { Text(stringResource(R.string.sensors_rtt, "%.1f".format(it))) }
        if (state.phase == SessionPhase.CONNECTED) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ChoiceButton(
                    stringResource(R.string.sensors_left_wrist),
                    selected = state.role == RoleCode.LEFT_WRIST,
                    onClick = { vm.setRole(RoleCode.LEFT_WRIST) },
                )
                ChoiceButton(
                    stringResource(R.string.sensors_right_wrist),
                    selected = state.role == RoleCode.RIGHT_WRIST,
                    onClick = { vm.setRole(RoleCode.RIGHT_WRIST) },
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SecondaryButton(stringResource(R.string.sensors_identify), vm::identify)
                SecondaryButton(stringResource(R.string.treadmill_disconnect), vm::disconnect)
            }
        }
    }
}

@Composable
private fun RecordingCard(
    state: SessionState,
    vm: SensorSessionViewModel,
) {
    Section(stringResource(R.string.sensors_recording)) {
        AppTextField(
            value = state.exercise,
            onValueChange = vm::setExercise,
            label = stringResource(R.string.sensors_exercise),
            modifier = Modifier.fillMaxWidth(),
        )
        when (state.phase) {
            SessionPhase.CONNECTED -> {
                PrimaryButton(stringResource(R.string.sensors_start_recording), vm::startRecording)
            }

            SessionPhase.RECORDING -> {
                PrimaryButton(
                    stringResource(
                        if (state.inSet) R.string.sensors_set_end else R.string.sensors_set_start,
                        state.sets + if (state.inSet) 0 else 1,
                    ),
                    onClick = vm::toggleSet,
                    modifier = Modifier.height(72.dp),
                )
                Text(
                    stringResource(
                        R.string.sensors_counters,
                        "%d:%02d".format(state.elapsedS / SECONDS_PER_MINUTE, state.elapsedS % SECONDS_PER_MINUTE),
                        state.samples,
                        state.samplesLost,
                        state.sets,
                    ),
                    style = MaterialTheme.typography.bodyMedium.tabular(),
                )
                LiveChart(state.accelG, state.gyroRadS)
                SecondaryButton(
                    stringResource(R.string.sensors_stop_recording),
                    onClick = vm::stopRecording,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            else -> {
                Unit
            }
        }
    }
}

@Composable
private fun LiveChart(
    accelG: List<Float>,
    gyroRadS: List<Float>,
) {
    val accelColor = MaterialTheme.extraColors.accent
    val gyroColor = MaterialTheme.colorScheme.onSurfaceVariant
    val gridColor = MaterialTheme.colorScheme.onSurface.copy(alpha = GRID_ALPHA)
    Text(stringResource(R.string.sensors_chart_legend), style = MaterialTheme.typography.bodySmall)
    Canvas(modifier = Modifier.fillMaxWidth().height(140.dp)) {
        fun line(
            values: List<Float>,
            max: Float,
            color: Color,
        ) {
            if (values.size < 2) return
            val path = Path()
            val dx = size.width / (values.size - 1)
            values.forEachIndexed { i, v ->
                val y = size.height * (1f - (v / max).coerceIn(0f, 1f))
                if (i == 0) path.moveTo(0f, y) else path.lineTo(i * dx, y)
            }
            drawPath(path, color, style = Stroke(width = 2.dp.toPx()))
        }
        val oneG = size.height * (1f - 1f / CHART_MAX_G)
        drawLine(gridColor, Offset(0f, oneG), Offset(size.width, oneG))
        line(gyroRadS, CHART_MAX_RAD_S, gyroColor)
        line(accelG, CHART_MAX_G, accelColor)
    }
}

private fun LazyListScope.recordingsList(
    recordings: List<SavedRecording>,
    uploads: SyncSnapshot,
    onShare: (SavedRecording) -> Unit,
    onSend: (SavedRecording) -> Unit,
    onSendAll: () -> Unit,
    onDelete: (SavedRecording) -> Unit,
) {
    if (recordings.isEmpty()) return
    item {
        Text(
            stringResource(R.string.sensors_saved),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.padding(horizontal = PageMargin),
        )
    }
    if (uploads.config != null) {
        item {
            val anyToSend =
                recordings.any {
                    it.id != null && UploadRules.needsUpload(recordingUploadState(it, uploads))
                }
            SecondaryButton(
                stringResource(R.string.upload_send_all_not_sent),
                onClick = onSendAll,
                enabled = anyToSend,
                modifier = Modifier.fillMaxWidth().padding(horizontal = PageMargin),
            )
        }
    }
    items(recordings, key = { it.file.name }) { r ->
        val upload = recordingUploadState(r, uploads)
        SettingsRow(
            title = r.file.name,
            description =
                stringResource(R.string.sensors_recording_size_kb, r.sizeKb) + "\n" + recordingUploadText(upload),
            trailing = {
                Row {
                    if (r.id != null && UploadRules.needsUpload(upload)) {
                        IconButton(onClick = { onSend(r) }) {
                            Icon(Icons.Filled.CloudUpload, contentDescription = stringResource(R.string.upload_send))
                        }
                    }
                    IconButton(onClick = { onShare(r) }) {
                        Icon(Icons.Filled.Share, contentDescription = stringResource(R.string.treadmill_share))
                    }
                    IconButton(onClick = { onDelete(r) }) {
                        Icon(Icons.Filled.Delete, contentDescription = stringResource(R.string.action_delete))
                    }
                }
            },
        )
    }
}

@Composable
private fun recordingUploadText(state: RecordingUploadState): String =
    when (state) {
        RecordingUploadState.NotConfigured -> stringResource(R.string.upload_state_not_configured)
        RecordingUploadState.NotSent -> stringResource(R.string.upload_state_not_sent)
        RecordingUploadState.Sent -> stringResource(R.string.upload_state_uploaded)
        is RecordingUploadState.Failed -> stringResource(R.string.upload_state_error, uploadErrorText(state.error))
    }

@Composable
private fun Section(
    title: String,
    content: @Composable () -> Unit,
) {
    Panel(Modifier.fillMaxWidth().padding(horizontal = PageMargin)) {
        Text(title, style = MaterialTheme.typography.titleMedium)
        content()
    }
}
