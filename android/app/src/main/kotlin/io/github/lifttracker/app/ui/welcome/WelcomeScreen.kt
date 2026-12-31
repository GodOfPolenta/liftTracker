// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.welcome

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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import io.github.lifttracker.app.R
import io.github.lifttracker.app.ui.components.PageMargin
import io.github.lifttracker.app.ui.components.PageScaffold
import io.github.lifttracker.app.ui.components.PrimaryButton
import io.github.lifttracker.app.ui.components.SecondaryButton

/**
 * The first start (ADR 0029): an invitation or a server, or only this phone. Without the page inside, only the first.
 * The buttons sit at the bottom and scroll with their texts, so that large text cuts nothing.
 */
@Composable
fun WelcomeScreen(
    hasPage: Boolean,
    onUsePhone: () -> Unit,
    onConnect: () -> Unit,
) {
    PageScaffold(
        title = { Text(stringResource(R.string.app_name)) },
        onBack = null,
    ) { padding ->
        Column(
            modifier =
                Modifier
                    .padding(padding)
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = PageMargin, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.Bottom),
        ) {
            PrimaryButton(stringResource(R.string.welcome_invited), onClick = onConnect)
            Hint(R.string.welcome_invited_text)
            if (hasPage) {
                SecondaryButton(
                    stringResource(R.string.welcome_uninvited),
                    onClick = onUsePhone,
                    modifier = Modifier.fillMaxWidth().padding(top = 16.dp),
                )
                Hint(R.string.welcome_uninvited_text)
            }
        }
    }
}

/** The small text under a button. */
@Composable
private fun Hint(text: Int) {
    Text(
        stringResource(text),
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
        modifier = Modifier.fillMaxWidth(),
    )
}
