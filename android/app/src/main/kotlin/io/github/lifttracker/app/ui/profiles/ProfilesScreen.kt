// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.profiles

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.github.lifttracker.app.R
import io.github.lifttracker.app.ui.components.AppTextField
import io.github.lifttracker.app.ui.components.Avatar
import io.github.lifttracker.app.ui.components.BottomBar
import io.github.lifttracker.app.ui.components.DestroyButton
import io.github.lifttracker.app.ui.components.DialogBackButton
import io.github.lifttracker.app.ui.components.LocalOnPanel
import io.github.lifttracker.app.ui.components.PageMargin
import io.github.lifttracker.app.ui.components.PageScaffold
import io.github.lifttracker.app.ui.components.PrimaryButton
import io.github.lifttracker.app.ui.components.SettingsRow
import io.github.lifttracker.app.ui.components.TextAction
import io.github.lifttracker.core.model.User
import java.util.Locale

@Composable
fun ProfilesScreen(
    state: ProfilesState,
    onCreate: (name: String, locale: String) -> Unit,
    onSelect: (String) -> Unit,
    onDelete: (String) -> Unit,
    onDone: (() -> Unit)?,
) {
    var showAdd by rememberSaveable { mutableStateOf(false) }
    var toDelete by rememberSaveable { mutableStateOf<String?>(null) }

    PageScaffold(
        title = { Text(stringResource(R.string.profiles_title)) },
        onBack = onDone,
        bottomBar = {
            BottomBar { PrimaryButton(stringResource(R.string.profiles_add), onClick = { showAdd = true }) }
        },
    ) { padding ->
        if (!state.loading && state.profiles.isEmpty()) {
            Text(
                stringResource(R.string.profiles_empty),
                modifier = Modifier.padding(padding).padding(horizontal = PageMargin, vertical = 12.dp),
            )
        }
        LazyColumn(modifier = Modifier.padding(padding).fillMaxSize()) {
            items(state.profiles, key = { it.id }) { user ->
                ProfileRow(
                    user = user,
                    active = user.id == state.activeId,
                    onClick = { onSelect(user.id) },
                    onDelete = { toDelete = user.id },
                )
            }
        }
    }

    if (showAdd) {
        AddProfileDialog(
            onDismiss = { showAdd = false },
            onConfirm = { name ->
                onCreate(name, if (Locale.getDefault().language == "it") "it" else "en")
                showAdd = false
            },
        )
    }

    toDelete?.let { id ->
        AlertDialog(
            onDismissRequest = { toDelete = null },
            title = { Text(stringResource(R.string.profiles_delete_title)) },
            text = { Text(stringResource(R.string.profiles_delete_text)) },
            confirmButton = {
                DestroyButton(stringResource(R.string.action_delete), onClick = {
                    onDelete(id)
                    toDelete = null
                })
            },
            dismissButton = {
                DialogBackButton(onClick = { toDelete = null })
            },
        )
    }
}

@Composable
private fun ProfileRow(
    user: User,
    active: Boolean,
    onClick: () -> Unit,
    onDelete: () -> Unit,
) {
    SettingsRow(
        title = user.displayName,
        description = if (active) stringResource(R.string.profiles_active) else null,
        onClick = onClick,
        leading = { Avatar(name = user.displayName, highlighted = active) },
        trailing = {
            IconButton(onClick = onDelete) {
                Icon(Icons.Filled.Delete, contentDescription = stringResource(R.string.action_delete))
            }
        },
    )
}

@Composable
private fun AddProfileDialog(
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit,
) {
    var name by rememberSaveable { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.profiles_add)) },
        text = {
            CompositionLocalProvider(LocalOnPanel provides true) {
                AppTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = stringResource(R.string.profiles_name),
                )
            }
        },
        confirmButton = {
            TextAction(
                stringResource(R.string.action_save),
                onClick = { onConfirm(name) },
                enabled = name.isNotBlank(),
            )
        },
        dismissButton = { TextAction(stringResource(R.string.action_cancel), onClick = onDismiss) },
    )
}
