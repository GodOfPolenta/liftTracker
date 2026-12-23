// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.health

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.R
import io.github.lifttracker.app.health.HealthAvailability
import io.github.lifttracker.app.health.HealthError
import io.github.lifttracker.app.health.HealthSyncStatus
import io.github.lifttracker.app.health.requestedPermissions
import io.github.lifttracker.app.ui.components.PageMargin
import io.github.lifttracker.app.ui.components.PageScaffold
import io.github.lifttracker.app.ui.components.PrimaryButton
import io.github.lifttracker.app.ui.components.SecondaryButton
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@Composable
fun HealthDataScreen(
    vm: HealthDataViewModel,
    onBack: () -> Unit,
) {
    val access by vm.access.collectAsStateWithLifecycle()
    val status by vm.status.collectAsStateWithLifecycle()
    BackHandler(onBack = onBack)
    LifecycleResumeEffect(vm) {
        vm.refresh()
        onPauseOrDispose {}
    }
    PageScaffold(title = { Text(stringResource(R.string.health_title)) }, onBack = onBack) { padding ->
        Column(
            modifier =
                Modifier
                    .padding(padding)
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = PageMargin, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                stringResource(R.string.health_intro),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            access?.let {
                when (it.availability) {
                    HealthAvailability.UNAVAILABLE -> Text(stringResource(R.string.health_unavailable))
                    HealthAvailability.UPDATE_REQUIRED -> Text(stringResource(R.string.health_update_required))
                    HealthAvailability.AVAILABLE -> Available(it, status, vm)
                }
            }
        }
    }
}

@Composable
private fun Available(
    access: HealthAccess,
    status: HealthSyncStatus,
    vm: HealthDataViewModel,
) {
    val request =
        rememberLauncherForActivityResult(PermissionController.createRequestPermissionResultContract()) {
            vm.onPermissionsResult()
        }
    val total = requestedPermissions.size
    val allowed = access.granted.size + access.metrics.size
    Text(
        when (allowed) {
            0 -> stringResource(R.string.health_permissions_needed)
            total -> stringResource(R.string.health_permissions_all)
            else -> stringResource(R.string.health_permissions_partial, allowed, total)
        },
        style = MaterialTheme.typography.titleMedium,
    )
    if (allowed < total) {
        SecondaryButton(
            stringResource(R.string.health_grant),
            onClick = { request.launch(requestedPermissions) },
            modifier = Modifier.fillMaxWidth(),
        )
        Text(stringResource(R.string.health_grant_hint), style = MaterialTheme.typography.bodySmall)
    }
    if (!access.serverConfigured) Text(stringResource(R.string.health_no_server))
    PrimaryButton(
        stringResource(R.string.health_sync_now),
        onClick = vm::syncNow,
        enabled = !status.running && access.serverConfigured && access.granted.isNotEmpty(),
    )
    SyncResult(status)
}

@Composable
private fun SyncResult(status: HealthSyncStatus) {
    if (status.running) Text(stringResource(R.string.health_syncing))
    val last = status.lastSyncAt
    Text(
        if (last == null) {
            stringResource(R.string.health_never_synced)
        } else {
            stringResource(R.string.health_last_sync, formatTime(last), status.lastSent)
        },
    )
    if (status.lastSkipped > 0) Text(stringResource(R.string.health_skipped, status.lastSkipped))
    status.error?.let {
        Text(
            stringResource(R.string.health_error, stringResource(errorText(it))),
            color = MaterialTheme.colorScheme.error,
        )
    }
}

private fun errorText(error: HealthError): Int =
    when (error) {
        HealthError.UNREACHABLE -> R.string.upload_error_unreachable
        HealthError.UNAUTHORIZED -> R.string.upload_error_unauthorized
        HealthError.SERVER -> R.string.upload_error_server
        HealthError.REJECTED -> R.string.upload_error_rejected
        HealthError.READ_FAILED -> R.string.health_error_read
    }

private fun formatTime(epochMs: Long): String =
    DateTimeFormatter
        .ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
        .format(Instant.ofEpochMilli(epochMs).atZone(ZoneId.systemDefault()))
