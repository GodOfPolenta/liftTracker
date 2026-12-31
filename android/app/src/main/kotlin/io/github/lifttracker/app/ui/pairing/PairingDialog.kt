// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.pairing

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.github.lifttracker.app.R
import io.github.lifttracker.app.network.LocalNetworkAccess
import io.github.lifttracker.app.ui.components.LocalNetworkNotice
import io.github.lifttracker.app.ui.components.TextAction
import io.github.lifttracker.app.ui.components.rememberBlocked
import io.github.lifttracker.core.sync.ClaimResult
import io.github.lifttracker.core.sync.ServerUrl

@Composable
fun PairingDialog(
    state: PairingState,
    localNetwork: LocalNetworkAccess,
    onConnect: () -> Unit,
    onCancel: () -> Unit,
) {
    val blocked = rememberBlocked(localNetwork, state.link.server, state.failure == ClaimResult.Unreachable)
    AlertDialog(
        onDismissRequest = onCancel,
        title = { Text(stringResource(R.string.pair_title)) },
        text = { PairingText(state, blocked) },
        confirmButton = {
            TextAction(stringResource(R.string.pair_connect), onClick = onConnect, enabled = !state.connecting)
        },
        dismissButton = {
            TextAction(stringResource(R.string.action_cancel), onClick = onCancel, enabled = !state.connecting)
        },
    )
}

@Composable
private fun PairingText(
    state: PairingState,
    blocked: Boolean,
) {
    val error = MaterialTheme.colorScheme.error
    Column(
        modifier = Modifier.verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(state.link.server, style = MaterialTheme.typography.titleMedium)
        Text(stringResource(R.string.pair_text))
        state.replaces?.let { Text(stringResource(R.string.pair_replaces, it)) }
        if (state.unsent > 0) {
            Text(pluralStringResource(R.plurals.server_move_unsent, state.unsent, state.unsent), color = error)
        }
        if (state.leavesPhonePage) Text(stringResource(R.string.server_phone_stays))
        if (state.cleartextWarning) Text(stringResource(R.string.server_cleartext_warning), color = error)
        if (state.connecting) Text(stringResource(R.string.pair_connecting))
        if (blocked) {
            LocalNetworkNotice()
        } else {
            state.failure?.let { Text(claimFailureText(it, state.link.server), color = error) }
        }
    }
}

/** Why a code did not connect, in plain words; also used by the server settings. */
@Composable
fun claimFailureText(
    failure: ClaimResult,
    server: String,
): String =
    when (failure) {
        ClaimResult.WrongCode -> stringResource(R.string.pair_wrong_code)
        ClaimResult.TooManyAttempts -> stringResource(R.string.pair_too_many)
        ClaimResult.ServerTooOld -> stringResource(R.string.pair_server_too_old)
        ClaimResult.Unreachable -> unreachableText(server)
        is ClaimResult.Unexpected -> stringResource(R.string.server_test_other, failure.httpCode)
        is ClaimResult.Connected -> stringResource(R.string.server_test_ok)
    }

/** What to check when [server] gives no answer: at home it is the network, elsewhere the address and the connection. */
@Composable
fun unreachableText(server: String): String {
    val local = ServerUrl.hostOf(server)?.let(ServerUrl::isPrivateHost) == true
    return stringResource(if (local) R.string.server_unreachable_local else R.string.server_test_unreachable)
}
