// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable

/** Brand colours (no dynamic colour, so the app keeps its own identity); follows the system dark mode. */
@Composable
fun LiftTrackerTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (isSystemInDarkTheme()) DarkColors else LightColors,
        typography = AppTypography,
        shapes = AppShapes,
        content = content,
    )
}
