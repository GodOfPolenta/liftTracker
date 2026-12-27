// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.welcome

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.github.lifttracker.app.R
import io.github.lifttracker.app.ui.components.BottomBar
import io.github.lifttracker.app.ui.components.PageMargin
import io.github.lifttracker.app.ui.components.PageScaffold
import io.github.lifttracker.app.ui.components.PrimaryButton
import io.github.lifttracker.app.ui.components.SecondaryButton

/** The first start (ADR 0029): only this phone, or a server. Without the page inside, only the server. */
@Composable
fun WelcomeScreen(
    hasPage: Boolean,
    onUsePhone: () -> Unit,
    onConnect: () -> Unit,
) {
    PageScaffold(
        title = { Text(stringResource(R.string.app_name)) },
        onBack = null,
        bottomBar = {
            BottomBar {
                if (hasPage) {
                    PrimaryButton(stringResource(R.string.welcome_phone), onClick = onUsePhone)
                    SecondaryButton(stringResource(R.string.welcome_server), onClick = onConnect)
                } else {
                    PrimaryButton(stringResource(R.string.welcome_server), onClick = onConnect)
                }
            }
        },
    ) { padding ->
        Column(
            modifier =
                Modifier
                    .padding(padding)
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = PageMargin, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (hasPage) Text(stringResource(R.string.welcome_phone_text), style = MaterialTheme.typography.bodyLarge)
            Text(stringResource(R.string.welcome_server_text), style = MaterialTheme.typography.bodyLarge)
        }
    }
}
