// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.github.lifttracker.app.R
import io.github.lifttracker.core.model.User

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    user: User,
    onOpenProfiles: () -> Unit,
    onOpenTreadmill: () -> Unit,
    onOpenSensors: () -> Unit,
    onOpenWorkout: () -> Unit,
    onOpenServer: () -> Unit,
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.app_name)) },
                actions = {
                    IconButton(onClick = onOpenProfiles) {
                        Icon(Icons.Filled.AccountCircle, contentDescription = stringResource(R.string.profiles_title))
                    }
                },
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier.padding(padding).padding(24.dp).fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                stringResource(R.string.home_greeting, user.displayName),
                style = MaterialTheme.typography.headlineSmall,
            )
            Button(onClick = onOpenWorkout, modifier = Modifier.fillMaxWidth().height(72.dp)) {
                Text(stringResource(R.string.home_workout), style = MaterialTheme.typography.titleLarge)
            }
            Text(stringResource(R.string.home_coming_soon))
            OutlinedButton(onClick = onOpenSensors) { Text(stringResource(R.string.home_sensors)) }
            OutlinedButton(onClick = onOpenServer) { Text(stringResource(R.string.home_server)) }
            OutlinedButton(onClick = onOpenTreadmill) { Text(stringResource(R.string.home_treadmill)) }
        }
    }
}
