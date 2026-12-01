// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight

private const val TABULAR_NUMBERS = "tnum"

/** Fixed-width digits, so timers and counters do not jitter while they tick. */
fun TextStyle.tabular(): TextStyle = copy(fontFeatureSettings = TABULAR_NUMBERS)

private val Base = Typography()

val AppTypography =
    Typography(
        displayLarge = Base.displayLarge.copy(fontWeight = FontWeight.Bold),
        displayMedium = Base.displayMedium.copy(fontWeight = FontWeight.Bold),
        displaySmall = Base.displaySmall.copy(fontWeight = FontWeight.Bold),
        headlineLarge = Base.headlineLarge.copy(fontWeight = FontWeight.Bold),
        headlineMedium = Base.headlineMedium.copy(fontWeight = FontWeight.Bold),
        headlineSmall = Base.headlineSmall.copy(fontWeight = FontWeight.SemiBold),
        titleLarge = Base.titleLarge.copy(fontWeight = FontWeight.SemiBold),
        titleMedium = Base.titleMedium.copy(fontWeight = FontWeight.SemiBold),
        titleSmall = Base.titleSmall.copy(fontWeight = FontWeight.SemiBold),
        labelLarge = Base.labelLarge.copy(fontWeight = FontWeight.SemiBold),
    )
