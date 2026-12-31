// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.treadmill

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import android.text.format.DateUtils
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.R
import io.github.lifttracker.app.treadmill.CardioList
import io.github.lifttracker.app.treadmill.FoundDevice
import io.github.lifttracker.app.treadmill.LocalCardio
import io.github.lifttracker.app.treadmill.RangeState
import io.github.lifttracker.app.treadmill.TreadmillNotice
import io.github.lifttracker.app.treadmill.TreadmillPhase
import io.github.lifttracker.app.treadmill.TreadmillState
import io.github.lifttracker.app.treadmill.blePermissions
import io.github.lifttracker.app.treadmill.machineName
import io.github.lifttracker.app.ui.components.AppSwitch
import io.github.lifttracker.app.ui.components.Busy
import io.github.lifttracker.app.ui.components.DestroyButton
import io.github.lifttracker.app.ui.components.DialogBackButton
import io.github.lifttracker.app.ui.components.PageMargin
import io.github.lifttracker.app.ui.components.PageScaffold
import io.github.lifttracker.app.ui.components.Panel
import io.github.lifttracker.app.ui.components.PrimaryButton
import io.github.lifttracker.app.ui.components.SecondaryButton
import io.github.lifttracker.app.ui.components.SettingsRow
import io.github.lifttracker.app.ui.components.TextAction
import io.github.lifttracker.app.ui.theme.tabular
import io.github.lifttracker.app.units.UnitSystem
import io.github.lifttracker.core.cardio.BeltWatcher
import io.github.lifttracker.core.cardio.CardioHeader
import io.github.lifttracker.core.cardio.CardioSummary
import io.github.lifttracker.core.cardio.HeartRange
import io.github.lifttracker.core.cardio.InclineOff
import io.github.lifttracker.core.cardio.InclineStatus
import io.github.lifttracker.core.ftms.MachineKind
import io.github.lifttracker.core.heartrate.HeartSource
import io.github.lifttracker.core.sync.UploadError
import kotlinx.coroutines.delay
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

private const val TICK_MS = 500L
private const val BPM_STEP = 5

/** The second tap of a double one lands on what has just appeared. */
private const val STRAY_TAP_MS = 500L

@Composable
fun TreadmillScreen(
    vm: TreadmillViewModel,
    kind: MachineKind?,
    onBack: () -> Unit,
    onSavedForWorkout: () -> Unit,
) {
    val state by vm.recording.state.collectAsStateWithLifecycle()
    val scan by vm.scan.collectAsStateWithLifecycle()
    val sessions by vm.sessions.collectAsStateWithLifecycle()
    val units by vm.units.collectAsStateWithLifecycle()
    var toDelete by remember { mutableStateOf<String?>(null) }
    var askDiscard by remember { mutableStateOf(false) }
    var askRange by rememberSaveable { mutableStateOf(false) }
    val names = MachineKind.entries.associateWith { stringResource(machineName(it)) }
    val connected = state.phase == TreadmillPhase.CONNECTED || state.phase == TreadmillPhase.RECORDING
    val shown = if (connected) state.kind else vm.expectedKind(kind)
    // However the screen is left, the link is dropped unless a session is being recorded.
    DisposableEffect(Unit) {
        vm.recording.sessionName = { names.getValue(it) }
        vm.open(kind)
        onDispose { vm.leave() }
    }
    OnePressEffects(vm, onSavedForWorkout)
    if (state.phase == TreadmillPhase.RECORDING || state.startCountdown != null) KeepScreenOn()
    val save = { if (vm.save()) onSavedForWorkout() }

    val leave = {
        vm.leave()
        onBack()
    }
    BackHandler(onBack = leave)

    PageScaffold(
        title = { Text(stringResource(machineName(shown))) },
        onBack = leave,
        bottomBar = { if (state.canStopBelt) StopBeltBar(onStop = vm.recording::stopBelt) },
    ) { padding ->
        LazyColumn(
            modifier = Modifier.padding(padding).fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item { Header(state, shown, scan, vm) }
            if (state.phase == TreadmillPhase.IDLE) {
                items(scan.devices, key = { it.id }) { d ->
                    SettingsRow(
                        title = d.name ?: d.id,
                        description = "${d.id} · ${d.rssi} dBm",
                        onClick = { vm.connect(d) },
                        trailing = { badge(d)?.let { Text(stringResource(it)) } },
                    )
                }
            }
            state.finished?.let { item { SummaryCard(it, units, onSave = save, onDiscard = { askDiscard = true }) } }
            connectedCards(state, units, vm, onAskRange = { askRange = true })
            savedSessions(sessions, units, onDelete = { toDelete = it })
        }
    }

    if (askRange) {
        RangeDialog(
            range = state.control.range,
            onUse = {
                askRange = false
                vm.memory.confirmRange()
                vm.recording.setHolding(true)
            },
            onChange = { askRange = false },
        )
    }

    if (askDiscard) DiscardDialog(onDiscard = vm.recording::discard, onDismiss = { askDiscard = false })

    toDelete?.let { id -> DeleteDialog(onDelete = { vm.delete(id) }, onDismiss = { toDelete = null }) }
}

private fun badge(device: FoundDevice): Int? =
    when {
        device.kind != null -> machineName(device.kind)
        device.advertisesFtms -> R.string.treadmill_ftms_badge
        device.advertisesSensor -> R.string.machine_sensor_badge
        else -> null
    }

/** What the one press to start and to end needs from the screen being there. */
@Composable
private fun OnePressEffects(
    vm: TreadmillViewModel,
    onSavedForWorkout: () -> Unit,
) {
    // In the background nobody watches the countdown.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { vm.recording.cancelStart() }
    val filled by rememberUpdatedState(onSavedForWorkout)
    LaunchedEffect(Unit) { vm.recording.filledSet.collect { filled() } }
}

/** The values and the button that stops the belt stay in reach while walking. */
@Composable
private fun KeepScreenOn() {
    val view = LocalView.current
    DisposableEffect(view) {
        view.keepScreenOn = true
        onDispose { view.keepScreenOn = false }
    }
}

/** What the screen is for, what went wrong and the buttons of the current phase. */
@Composable
private fun Header(
    state: TreadmillState,
    kind: MachineKind?,
    scan: ScanState,
    vm: TreadmillViewModel,
) {
    Column(
        modifier = Modifier.padding(horizontal = PageMargin),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            stringResource(
                when (kind) {
                    MachineKind.TREADMILL -> R.string.treadmill_record_intro
                    null -> R.string.machine_intro_any
                    else -> R.string.machine_intro
                },
            ),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        val noticeKind = state.kind ?: kind
        state.notice?.let { Text(noticeText(it, noticeKind), color = MaterialTheme.colorScheme.error) }
        if (scan.failed) {
            Text(noticeText(TreadmillNotice.CONNECTION_FAILED, kind), color = MaterialTheme.colorScheme.error)
        }
        Connection(state, scan.scanning, vm)
    }
}

@Composable
private fun DeleteDialog(
    onDelete: () -> Unit,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        text = { Text(stringResource(R.string.treadmill_delete_q)) },
        confirmButton = {
            DestroyButton(stringResource(R.string.treadmill_delete), onClick = {
                onDelete()
                onDismiss()
            })
        },
        dismissButton = { DialogBackButton(onClick = onDismiss) },
    )
}

@Composable
private fun DiscardDialog(
    onDiscard: () -> Unit,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        text = { Text(stringResource(R.string.treadmill_discard_q)) },
        confirmButton = {
            DestroyButton(stringResource(R.string.treadmill_discard), onClick = {
                onDiscard()
                onDismiss()
            })
        },
        dismissButton = { DialogBackButton(onClick = onDismiss) },
    )
}

/** Asked once, before the range starts to move the incline for someone who never chose it. */
@Composable
private fun RangeDialog(
    range: HeartRange,
    onUse: () -> Unit,
    onChange: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onChange,
        title = { Text(stringResource(R.string.treadmill_range_ask_title)) },
        text = { Text(stringResource(R.string.treadmill_range_ask_text, range.lowBpm, range.highBpm)) },
        confirmButton = { TextAction(stringResource(R.string.treadmill_range_ask_use), onClick = onUse) },
        dismissButton = { TextAction(stringResource(R.string.treadmill_range_ask_change), onClick = onChange) },
    )
}

/** The live values and what can be changed: on a treadmill the heart rate range, else the resistance. */
private fun LazyListScope.connectedCards(
    state: TreadmillState,
    units: UnitSystem,
    vm: TreadmillViewModel,
    onAskRange: () -> Unit,
) {
    if (state.phase != TreadmillPhase.CONNECTED && state.phase != TreadmillPhase.RECORDING) return
    val kind = state.kind ?: return
    if (kind != MachineKind.TREADMILL) {
        machineCards(state, kind, units, onResistance = vm.recording::changeResistance)
        return
    }
    item { LiveCard(state, units) }
    if (state.control.machine == null && state.control.offReason == null) return
    item {
        RangeCard(
            control = state.control,
            recording = state.phase == TreadmillPhase.RECORDING,
            onRange = vm.recording::setRange,
            onHolding = { on ->
                if (on && !vm.memory.rangeChosen) onAskRange() else vm.recording.setHolding(on)
            },
        )
    }
}

/** Scan, connect and record buttons, with the permissions they need. */
@Composable
private fun Connection(
    state: TreadmillState,
    scanning: Boolean,
    vm: TreadmillViewModel,
) {
    val context = LocalContext.current

    fun granted(permission: String) =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
    val bluetooth =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
            if (result.values.all { it }) vm.startScan()
        }
    when (state.phase) {
        TreadmillPhase.IDLE ->
            if (scanning) {
                SecondaryButton(
                    stringResource(R.string.treadmill_stop),
                    onClick = vm::stopScan,
                    modifier = Modifier.fillMaxWidth(),
                )
                Busy()
            } else {
                PrimaryButton(stringResource(R.string.treadmill_scan), onClick = {
                    val missing = blePermissions().filterNot(::granted)
                    if (missing.isEmpty()) vm.startScan() else bluetooth.launch(missing.toTypedArray())
                })
            }

        TreadmillPhase.CONNECTING -> {
            Text(stringResource(R.string.treadmill_connecting, state.deviceName ?: ""))
            Busy()
            SecondaryButton(
                stringResource(R.string.treadmill_disconnect),
                onClick = vm.recording::disconnect,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        TreadmillPhase.CONNECTED -> Connected(state, vm)

        TreadmillPhase.RECORDING -> Recording(state, vm)
    }
}

/** Starts the belt, or records without doing so. */
@Composable
private fun Connected(
    state: TreadmillState,
    vm: TreadmillViewModel,
) {
    Text(stringResource(R.string.treadmill_connected, state.deviceName ?: ""))
    val countdown = state.startCountdown
    when {
        state.stoppingBelt ->
            Text(
                stringResource(R.string.treadmill_stopping),
                style = MaterialTheme.typography.titleMedium,
            )
        countdown != null -> Countdown(countdown, onCancel = vm.recording::cancelStart)
        else -> StartActions(state, vm)
    }
}

@Composable
private fun StartActions(
    state: TreadmillState,
    vm: TreadmillViewModel,
) {
    val context = LocalContext.current
    val name = stringResource(machineName(state.kind))
    val speed = state.live.speedMps
    val offerStart = state.canStopBelt && speed != null && speed < BeltWatcher.MOVING_MPS
    // The button waiting for the permission answer: true starts the belt. Forgotten in the
    // background, so that an answer arriving later does nothing.
    var pressed by remember { mutableStateOf<Boolean?>(null) }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { pressed = null }
    val go = {
        when (pressed) {
            true -> vm.recording.startBelt(name)
            false -> vm.recording.start(name)
            null -> Unit
        }
        pressed = null
    }
    // It goes on whatever the answer: without it only the notifications are hidden.
    val notifications =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { go() }
    val press = { belt: Boolean ->
        pressed = belt
        val permission = Manifest.permission.POST_NOTIFICATIONS
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, permission) != PackageManager.PERMISSION_GRANTED
        ) {
            notifications.launch(permission)
        } else {
            go()
        }
    }
    val free = state.finished == null
    if (offerStart) {
        PrimaryButton(
            stringResource(R.string.treadmill_belt_start),
            enabled = free && !state.startingBelt,
            onClick = { press(true) },
        )
        if (state.startingBelt) Busy()
        TextAction(stringResource(R.string.treadmill_record_only), enabled = free, onClick = { press(false) })
    } else {
        PrimaryButton(stringResource(R.string.treadmill_record_start), enabled = free, onClick = { press(false) })
    }
    SecondaryButton(
        stringResource(R.string.treadmill_disconnect),
        onClick = vm.recording::disconnect,
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun Countdown(
    seconds: Int,
    onCancel: () -> Unit,
) {
    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(seconds.toString(), style = MaterialTheme.typography.displayLarge.tabular())
        Text(stringResource(R.string.treadmill_countdown_warning), textAlign = TextAlign.Center)
        PrimaryButton(stringResource(R.string.treadmill_cancel), onClick = onCancel)
    }
}

@Composable
private fun Recording(
    state: TreadmillState,
    vm: TreadmillViewModel,
) {
    val label = if (state.reconnecting) R.string.treadmill_reconnecting else R.string.treadmill_recording
    Text(stringResource(label), style = MaterialTheme.typography.titleMedium)
    if (state.ending) Text(stringResource(R.string.treadmill_ending), style = MaterialTheme.typography.titleMedium)
    val treadmill = state.kind == MachineKind.TREADMILL
    PrimaryButton(
        stringResource(if (treadmill) R.string.treadmill_end_save else R.string.machine_end_save),
        onClick = vm.recording::endNow,
    )
    TextAction(
        stringResource(if (treadmill) R.string.treadmill_record_only_stop else R.string.machine_end_review),
        onClick = vm.recording::stop,
    )
}

@Composable
private fun LiveCard(
    state: TreadmillState,
    units: UnitSystem,
) {
    val now = rememberNow(state.startedElapsedMs)
    val live = state.live
    ValueCard {
        state.startedElapsedMs?.let {
            BigValue(R.string.treadmill_time, duration((now - it).coerceAtLeast(0) / 1000))
        }
        Row(modifier = Modifier.fillMaxWidth()) {
            BigValue(
                R.string.treadmill_hr,
                format(R.string.treadmill_bpm, live.heartRateBpm?.toDouble(), decimals = 0),
                Modifier.weight(1f),
                live.heartSource?.let { stringResource(sourceName(it)) },
            )
            BigValue(
                R.string.treadmill_incline_label,
                format(R.string.treadmill_pct, live.inclinePercent),
                Modifier.weight(1f),
            )
        }
        Row(modifier = Modifier.fillMaxWidth()) {
            BigValue(
                R.string.treadmill_speed_label,
                format(units.speedText, live.speedMps?.let(units::speed)),
                Modifier.weight(1f),
            )
            BigValue(
                R.string.treadmill_dist,
                format(units.distanceText, live.distanceM?.let(units::distance), decimals = 2),
                Modifier.weight(1f),
            )
        }
    }
}

internal val UnitSystem.distanceText: Int
    get() =
        when (this) {
            UnitSystem.METRIC -> R.string.treadmill_km
            UnitSystem.IMPERIAL -> R.string.treadmill_mi
        }

internal val UnitSystem.speedText: Int
    get() =
        when (this) {
            UnitSystem.METRIC -> R.string.treadmill_kmh
            UnitSystem.IMPERIAL -> R.string.treadmill_mph
        }

internal val UnitSystem.climbText: Int
    get() =
        when (this) {
            UnitSystem.METRIC -> R.string.treadmill_m
            UnitSystem.IMPERIAL -> R.string.treadmill_ft
        }

/** The monotonic time, ticking while a session started at [startedElapsedMs] runs. */
@Composable
internal fun rememberNow(startedElapsedMs: Long?): Long {
    var now by remember { mutableLongStateOf(SystemClock.elapsedRealtime()) }
    LaunchedEffect(startedElapsedMs) {
        while (startedElapsedMs != null) {
            now = SystemClock.elapsedRealtime()
            delay(TICK_MS)
        }
    }
    return now
}

@Composable
internal fun BigValue(
    label: Int,
    value: String,
    modifier: Modifier = Modifier,
    note: String? = null,
) {
    Column(modifier = modifier) {
        Text(value, style = MaterialTheme.typography.displaySmall.tabular())
        val muted = MaterialTheme.colorScheme.onSurfaceVariant
        Text(stringResource(label), style = MaterialTheme.typography.bodyMedium, color = muted)
        note?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = muted) }
    }
}

internal fun sourceName(source: HeartSource) =
    when (source) {
        HeartSource.WATCH -> R.string.treadmill_source_watch
        HeartSource.STRAP -> R.string.treadmill_source_strap
        HeartSource.MACHINE -> R.string.treadmill_source_machine
    }

/** The heart rate range held with the incline (docs/treadmill.md). */
@Composable
private fun RangeCard(
    control: RangeState,
    recording: Boolean,
    onRange: (HeartRange) -> Unit,
    onHolding: (Boolean) -> Unit,
) {
    val range = control.range
    val machineMax = control.machine?.maxPercent
    ValueCard {
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                stringResource(R.string.treadmill_range_title),
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.weight(1f),
            )
            val label = stringResource(R.string.treadmill_range_title)
            AppSwitch(
                checked = control.on,
                onCheckedChange = onHolding,
                enabled = control.on || recording && control.machine != null,
                modifier = Modifier.semantics { contentDescription = label },
            )
        }
        Text(rangeSentence(control, recording), style = MaterialTheme.typography.bodyMedium)
        Stepper(
            label = stringResource(R.string.treadmill_range_low),
            value = stringResource(R.string.treadmill_bpm, range.lowBpm.toString()),
            onMinus = { onRange(range.withLow(range.lowBpm - BPM_STEP)) },
            onPlus = { onRange(range.withLow(range.lowBpm + BPM_STEP)) },
        )
        Stepper(
            label = stringResource(R.string.treadmill_range_high),
            value = stringResource(R.string.treadmill_bpm, range.highBpm.toString()),
            onMinus = { onRange(range.withHigh(range.highBpm - BPM_STEP)) },
            onPlus = { onRange(range.withHigh(range.highBpm + BPM_STEP)) },
        )
        if (machineMax != null) {
            val shown = range.maxInclinePercent.coerceAtMost(machineMax)
            Stepper(
                label = stringResource(R.string.treadmill_range_incline),
                value = format(R.string.treadmill_pct, shown),
                onMinus = { onRange(range.withMaxIncline(shown - 1, machineMax)) },
                onPlus = { onRange(range.withMaxIncline(shown + 1, machineMax)) },
            )
        }
    }
}

@Composable
internal fun Stepper(
    label: String,
    value: String,
    onMinus: () -> Unit,
    onPlus: () -> Unit,
    enabled: Boolean = true,
) {
    val less = stringResource(R.string.treadmill_less, label)
    val more = stringResource(R.string.treadmill_more, label)
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, modifier = Modifier.weight(1f))
        SecondaryButton(
            onClick = onMinus,
            enabled = enabled,
            modifier = Modifier.semantics { contentDescription = less },
        ) {
            Text("−", style = MaterialTheme.typography.titleLarge)
        }
        Text(
            value,
            style = MaterialTheme.typography.titleLarge.tabular(),
            textAlign = TextAlign.Center,
            modifier = Modifier.width(96.dp),
        )
        SecondaryButton(
            onClick = onPlus,
            enabled = enabled,
            modifier = Modifier.semantics { contentDescription = more },
        ) {
            Text("+", style = MaterialTheme.typography.titleLarge)
        }
    }
}

/** Why the control is off, or how to turn it on. */
private fun offSentence(
    reason: InclineOff?,
    recording: Boolean,
): Int =
    when (reason) {
        InclineOff.MANUAL_CHANGE -> R.string.treadmill_off_manual
        InclineOff.COMMAND_FAILED -> R.string.treadmill_off_failed
        InclineOff.LINK_LOST -> R.string.treadmill_off_link
        InclineOff.SESSION_ENDED -> R.string.treadmill_off_ended
        null -> if (recording) R.string.treadmill_range_off else R.string.treadmill_range_later
    }

/** What the control is doing, or why it is off. */
@Composable
private fun rangeSentence(
    control: RangeState,
    recording: Boolean,
): String {
    val off = offSentence(control.offReason, recording)
    return stringResource(
        when (control.status) {
            InclineStatus.OFF -> off
            InclineStatus.HOLDING -> R.string.treadmill_range_holding
            InclineStatus.RAISING -> R.string.treadmill_range_raising
            InclineStatus.LOWERING -> R.string.treadmill_range_lowering
            InclineStatus.WAITING_HEART_RATE -> R.string.treadmill_range_no_heart
            InclineStatus.WAITING_INCLINE -> R.string.treadmill_range_no_incline
            InclineStatus.BELT_STILL -> R.string.treadmill_range_still
            InclineStatus.HEART_RATE_FELL -> R.string.treadmill_range_heart_fell
            InclineStatus.HEART_RATE_TOO_LOW -> R.string.treadmill_range_heart_low
        },
    )
}

@Composable
private fun StopBeltBar(onStop: () -> Unit) {
    val shownAt = remember { SystemClock.elapsedRealtime() }
    Button(
        onClick = { if (SystemClock.elapsedRealtime() - shownAt >= STRAY_TAP_MS) onStop() },
        colors =
            ButtonDefaults.buttonColors(
                containerColor = MaterialTheme.colorScheme.error,
                contentColor = MaterialTheme.colorScheme.onError,
            ),
        modifier =
            Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = PageMargin, vertical = 12.dp)
                .height(64.dp),
        shape = MaterialTheme.shapes.medium,
    ) {
        Text(stringResource(R.string.treadmill_record_stop_belt), style = MaterialTheme.typography.titleLarge)
    }
}

@Composable
private fun SummaryCard(
    finished: CardioHeader,
    units: UnitSystem,
    onSave: () -> Unit,
    onDiscard: () -> Unit,
) {
    val s = finished.summary
    ValueCard {
        Text(stringResource(R.string.treadmill_summary), style = MaterialTheme.typography.titleMedium)
        if (finished.kind == MachineKind.TREADMILL) {
            TreadmillSummary(finished.summary, units)
        } else {
            MachineSummary(finished.summary, finished.kind, units)
        }
        PrimaryButton(stringResource(R.string.treadmill_confirm_save), onSave)
        SecondaryButton(
            stringResource(R.string.treadmill_discard),
            onClick = onDiscard,
            modifier = Modifier.fillMaxWidth(),
            danger = true,
        )
    }
}

@Composable
private fun TreadmillSummary(
    s: CardioSummary,
    units: UnitSystem,
) {
    Value(R.string.treadmill_time, duration(s.durationS))
    Value(R.string.treadmill_dist, units.distanceText, s.distanceM?.let(units::distance), decimals = 2)
    Value(R.string.treadmill_avg_speed, units.speedText, s.avgSpeedMps?.let(units::speed))
    Value(R.string.treadmill_max_speed, units.speedText, s.maxSpeedMps?.let(units::speed))
    Value(R.string.treadmill_avg_incline, R.string.treadmill_pct, s.avgInclinePercent)
    Value(R.string.treadmill_gain, units.climbText, s.elevationGainM?.let(units::climb), decimals = 0)
    Value(R.string.treadmill_avg_hr, R.string.treadmill_bpm, s.avgHrBpm, decimals = 0)
    Value(R.string.treadmill_max_hr, R.string.treadmill_bpm, s.maxHrBpm, decimals = 0)
    Value(R.string.treadmill_energy_label, R.string.treadmill_kcal, s.energyKcal?.toDouble(), decimals = 0)
}

private fun LazyListScope.savedSessions(
    list: CardioList,
    units: UnitSystem,
    onDelete: (String) -> Unit,
) {
    item {
        Column(modifier = Modifier.padding(horizontal = PageMargin)) {
            Text(stringResource(R.string.treadmill_saved), style = MaterialTheme.typography.titleMedium)
            if (list.sessions.isEmpty()) Text(stringResource(R.string.treadmill_none))
            list.error?.let {
                Text(
                    stringResource(R.string.treadmill_error, errorText(it)),
                    color = MaterialTheme.colorScheme.error,
                )
            }
        }
    }
    items(list.sessions, key = { it.header.id }) { SessionRow(it, units, onDelete) }
}

@Composable
private fun SessionRow(
    session: LocalCardio,
    units: UnitSystem,
    onDelete: (String) -> Unit,
) {
    val header = session.header
    val date =
        DateTimeFormatter
            .ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
            .format(header.startedAt.atZone(ZoneId.systemDefault()))
    val distance =
        header.summary.distanceM?.let {
            stringResource(units.distanceText, number(units.distance(it), 2))
        }
    val status =
        stringResource(if (session.uploaded) R.string.treadmill_uploaded else R.string.treadmill_waiting)
    SettingsRow(
        title = date,
        description =
            listOfNotNull(
                header.kind.takeIf { it != MachineKind.TREADMILL }?.let { stringResource(machineName(it)) },
                duration(header.summary.durationS),
                distance,
                status,
            ).joinToString(" · "),
        trailing = {
            IconButton(onClick = { onDelete(header.id) }) {
                Icon(Icons.Filled.Delete, contentDescription = stringResource(R.string.treadmill_delete))
            }
        },
    )
}

@Composable
internal fun ValueCard(content: @Composable () -> Unit) {
    Panel(Modifier.fillMaxWidth().padding(horizontal = PageMargin)) { content() }
}

@Composable
internal fun Value(
    label: Int,
    value: String,
) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(stringResource(label))
        Text(value, style = MaterialTheme.typography.titleLarge)
    }
}

@Composable
internal fun Value(
    label: Int,
    pattern: Int,
    value: Double?,
    decimals: Int = 1,
) {
    Value(label, format(pattern, value, decimals))
}

@Composable
internal fun format(
    pattern: Int,
    value: Double?,
    decimals: Int = 1,
): String = if (value == null) "-" else stringResource(pattern, number(value, decimals))

@Composable
private fun noticeText(
    notice: TreadmillNotice,
    kind: MachineKind?,
): String {
    val treadmill = kind == MachineKind.TREADMILL
    return stringResource(
        when (notice) {
            TreadmillNotice.CONNECTION_FAILED ->
                if (treadmill) R.string.treadmill_n_failed else R.string.machine_n_failed
            TreadmillNotice.DISCONNECTED -> if (treadmill) R.string.treadmill_n_disc else R.string.machine_n_disc
            TreadmillNotice.LINK_LOST -> R.string.treadmill_n_lost
            TreadmillNotice.NOTHING_RECORDED ->
                if (treadmill) R.string.treadmill_n_nothing else R.string.machine_n_nothing
            TreadmillNotice.NOT_SAVED -> R.string.treadmill_n_notsaved
            TreadmillNotice.STOP_FAILED -> R.string.treadmill_n_stop_failed
            TreadmillNotice.START_FAILED -> R.string.treadmill_n_start_failed
        },
    )
}

@Composable
private fun errorText(error: UploadError) =
    stringResource(
        when (error) {
            UploadError.UNREACHABLE -> R.string.upload_error_unreachable
            UploadError.SERVER -> R.string.upload_error_server
            UploadError.UNAUTHORIZED -> R.string.upload_error_unauthorized
            else -> R.string.upload_error_rejected
        },
    )

internal fun number(
    value: Double,
    decimals: Int,
) = String.format(Locale.getDefault(), "%.${decimals}f", value)

internal fun duration(seconds: Long): String = DateUtils.formatElapsedTime(seconds)
