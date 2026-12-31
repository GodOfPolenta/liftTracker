// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.settings

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.R
import io.github.lifttracker.app.network.LocalNetworkAccess
import io.github.lifttracker.app.sync.DownloadResult
import io.github.lifttracker.app.ui.components.AppTextField
import io.github.lifttracker.app.ui.components.DestroyButton
import io.github.lifttracker.app.ui.components.DialogBackButton
import io.github.lifttracker.app.ui.components.LocalNetworkNotice
import io.github.lifttracker.app.ui.components.PageMargin
import io.github.lifttracker.app.ui.components.PageScaffold
import io.github.lifttracker.app.ui.components.PrimaryButton
import io.github.lifttracker.app.ui.components.SecondaryButton
import io.github.lifttracker.app.ui.components.rememberAskFirst
import io.github.lifttracker.app.ui.components.rememberBlocked
import io.github.lifttracker.app.ui.pairing.claimFailureText
import io.github.lifttracker.app.ui.pairing.unreachableText
import io.github.lifttracker.app.ui.theme.extraColors
import io.github.lifttracker.core.sync.ClaimResult
import io.github.lifttracker.core.sync.ConnectionStatus
import io.github.lifttracker.core.sync.Credential
import io.github.lifttracker.core.sync.ServerUrl

@Composable
fun ServerSettingsScreen(
    vm: ServerSettingsViewModel,
    localNetwork: LocalNetworkAccess,
    onBack: () -> Unit,
) {
    val state by vm.state.collectAsStateWithLifecycle()
    val sync by vm.sync.collectAsStateWithLifecycle()
    var askRemove by remember { mutableStateOf(false) }
    val address = ServerUrl.normalize(state.url).orEmpty()
    val askFirst = rememberAskFirst(localNetwork)
    val blocked = rememberBlocked(localNetwork, address, state.unreachable)
    BackHandler(onBack = onBack)
    PageScaffold(title = { Text(stringResource(R.string.server_title)) }, onBack = onBack) { padding ->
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
                stringResource(R.string.server_intro),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (sync.showsPhonePage) {
                Text(stringResource(R.string.server_phone_stays), style = MaterialTheme.typography.bodyMedium)
            }
            AppTextField(
                value = state.url,
                onValueChange = vm::onUrlChange,
                label = stringResource(R.string.server_url),
                supportingText =
                    stringResource(if (state.urlInvalid) R.string.server_url_invalid else R.string.server_url_hint),
                isError = state.urlInvalid,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                modifier = Modifier.fillMaxWidth(),
            )
            if (state.cleartextWarning) {
                Text(
                    stringResource(R.string.server_cleartext_warning),
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            CodeField(state, onChange = vm::onTokenChange, onToggle = vm::toggleToken)
            Text(
                stringResource(R.string.server_qr_hint),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            PrimaryButton(
                stringResource(R.string.action_save),
                { askFirst(address) { vm.save() } },
                enabled = !state.claiming,
            )
            if (state.claiming) Text(stringResource(R.string.pair_connecting))
            state.claimFailure?.let { ClaimFailure(it, address, blocked) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                // A code cannot be tested without spending it.
                if (Credential.isToken(state.token) || state.saved) {
                    SecondaryButton(
                        stringResource(R.string.server_test),
                        onClick = { askFirst(address, vm::test) },
                        enabled = !state.testing,
                    )
                }
                if (sync.config != null) {
                    SecondaryButton(
                        stringResource(R.string.server_remove),
                        onClick = { askRemove = true },
                        danger = true,
                    )
                }
            }
            if (state.saved) Text(stringResource(R.string.server_saved))
            if (state.testing) Text(stringResource(R.string.server_testing))
            state.status?.let { StatusText(it, state.httpCode, address, blocked) }
            DownloadSection(state, address, blocked) { askFirst(address, vm::downloadHistory) }
        }
    }
    if (askRemove) {
        RemoveDialog(
            phoneChosen = sync.phoneOnly,
            unsent = sync.unsent,
            onRemove = vm::clear,
            onDismiss = { askRemove = false },
        )
    }
    state.askMove?.let { MoveDialog(unsent = it, onAnswer = vm::answerMove) }
}

/** The last attempt got no answer at all. */
private val ServerSettingsState.unreachable: Boolean
    get() =
        claimFailure == ClaimResult.Unreachable ||
            status == ConnectionStatus.UNREACHABLE ||
            (downloadResult as? DownloadResult.ListFailed)?.let { it.code == null } == true

@Composable
private fun ClaimFailure(
    failure: ClaimResult,
    address: String,
    blocked: Boolean,
) {
    if (blocked && failure == ClaimResult.Unreachable) {
        LocalNetworkNotice()
    } else {
        Text(claimFailureText(failure, address), color = MaterialTheme.colorScheme.error)
    }
}

@Composable
private fun CodeField(
    state: ServerSettingsState,
    onChange: (String) -> Unit,
    onToggle: () -> Unit,
) {
    AppTextField(
        value = state.token,
        onValueChange = onChange,
        label = stringResource(R.string.server_code),
        supportingText =
            stringResource(if (state.tokenMissing) R.string.server_code_missing else R.string.server_code_hint),
        isError = state.tokenMissing,
        // A code is typed in the open; a token stays hidden.
        visualTransformation =
            if (state.showToken || !Credential.isToken(state.token)) {
                VisualTransformation.None
            } else {
                PasswordVisualTransformation()
            },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
        trailingIcon = {
            IconButton(onClick = onToggle) {
                Icon(
                    if (state.showToken) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                    contentDescription = stringResource(R.string.server_token_toggle),
                )
            }
        },
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun RemoveDialog(
    phoneChosen: Boolean,
    unsent: Int,
    onRemove: () -> Unit,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        text = {
            val question = stringResource(R.string.server_remove_q)
            val phone = if (phoneChosen) "\n\n" + stringResource(R.string.server_remove_phone) else ""
            val waiting =
                if (unsent > 0) {
                    "\n\n" + pluralStringResource(R.plurals.server_remove_unsent, unsent, unsent)
                } else {
                    ""
                }
            Text(question + phone + waiting, modifier = Modifier.verticalScroll(rememberScrollState()))
        },
        confirmButton = {
            DestroyButton(stringResource(R.string.server_remove), onClick = {
                onRemove()
                onDismiss()
            })
        },
        dismissButton = { DialogBackButton(onClick = onDismiss) },
    )
}

@Composable
private fun MoveDialog(
    unsent: Int,
    onAnswer: (change: Boolean) -> Unit,
) {
    AlertDialog(
        onDismissRequest = { onAnswer(false) },
        text = {
            Text(
                pluralStringResource(R.plurals.server_move_unsent, unsent, unsent),
                modifier = Modifier.verticalScroll(rememberScrollState()),
            )
        },
        confirmButton = {
            DestroyButton(stringResource(R.string.server_change_anyway), onClick = { onAnswer(true) })
        },
        dismissButton = { DialogBackButton(onClick = { onAnswer(false) }) },
    )
}

@Composable
private fun DownloadSection(
    state: ServerSettingsState,
    address: String,
    blocked: Boolean,
    onDownload: () -> Unit,
) {
    Text(stringResource(R.string.download_title), style = MaterialTheme.typography.titleMedium)
    Text(
        if (state.profileName != null) {
            stringResource(R.string.download_into_profile, state.profileName)
        } else {
            stringResource(R.string.download_no_profile)
        },
        style = MaterialTheme.typography.bodyMedium,
    )
    SecondaryButton(
        stringResource(R.string.download_action),
        onClick = onDownload,
        enabled = !state.downloading && state.saved && state.profileName != null,
        modifier = Modifier.fillMaxWidth(),
    )
    if (state.downloading) {
        Text(stringResource(R.string.download_progress, state.downloadDone, state.downloadTotal))
    }
    when (val r = state.downloadResult) {
        is DownloadResult.Done ->
            Text(
                stringResource(
                    R.string.download_result,
                    r.summary.downloaded,
                    r.summary.alreadyPresent,
                    r.summary.failed,
                ),
                color =
                    if (r.summary.failed == 0) {
                        MaterialTheme.extraColors.ok
                    } else {
                        MaterialTheme.colorScheme.error
                    },
            )
        is DownloadResult.ListFailed ->
            if (blocked && r.code == null) {
                LocalNetworkNotice()
            } else {
                Text(
                    if (r.code == null) {
                        unreachableText(address)
                    } else {
                        stringResource(R.string.server_test_other, r.code)
                    },
                    color = MaterialTheme.colorScheme.error,
                )
            }
        DownloadResult.NotConfigured ->
            Text(stringResource(R.string.upload_state_not_configured), color = MaterialTheme.colorScheme.error)
        null -> Unit
    }
}

@Composable
private fun StatusText(
    status: ConnectionStatus,
    httpCode: Int?,
    address: String,
    blocked: Boolean,
) {
    if (blocked && status == ConnectionStatus.UNREACHABLE) {
        LocalNetworkNotice()
        return
    }
    Text(
        when (status) {
            ConnectionStatus.OK -> stringResource(R.string.server_test_ok)
            ConnectionStatus.UNAUTHORIZED -> stringResource(R.string.server_test_unauthorized)
            ConnectionStatus.UNREACHABLE -> unreachableText(address)
            ConnectionStatus.OTHER -> stringResource(R.string.server_test_other, httpCode ?: 0)
        },
        color =
            if (status == ConnectionStatus.OK) {
                MaterialTheme.extraColors.ok
            } else {
                MaterialTheme.colorScheme.error
            },
    )
}
