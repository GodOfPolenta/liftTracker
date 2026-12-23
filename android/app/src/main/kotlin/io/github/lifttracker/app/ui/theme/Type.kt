// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import io.github.lifttracker.app.R

private const val TABULAR_NUMBERS = "tnum"

/** Fixed-width digits, so timers and counters do not jitter while they tick. */
fun TextStyle.tabular(): TextStyle = copy(fontFeatureSettings = TABULAR_NUMBERS)

private val Barlow =
    FontFamily(
        Font(R.font.barlow_400, FontWeight.Normal),
        Font(R.font.barlow_600, FontWeight.SemiBold),
        Font(R.font.barlow_700, FontWeight.Bold),
    )

private val BarlowSemiCondensed = FontFamily(Font(R.font.barlow_semi_condensed_700, FontWeight.Bold))

/** Titles and large numbers. */
private fun title(size: Int) =
    TextStyle(
        fontFamily = BarlowSemiCondensed,
        fontWeight = FontWeight.Bold,
        fontSize = size.sp,
        lineHeight = (size * 1.15f).sp,
    )

private fun text(
    size: Int,
    weight: FontWeight = FontWeight.Normal,
) = TextStyle(fontFamily = Barlow, fontWeight = weight, fontSize = size.sp, lineHeight = (size * 1.35f).sp)

// The type table of docs/design.md.
val AppTypography =
    Typography(
        displayLarge = title(57),
        // A number being edited, the running time.
        displayMedium = title(37),
        // A result (duration, volume).
        displaySmall = title(28),
        // Page title, without and with a back arrow.
        headlineLarge = title(30),
        headlineMedium = title(30),
        headlineSmall = title(24),
        // Exercise name.
        titleLarge = title(21),
        // Section title.
        titleMedium = text(17, FontWeight.Bold),
        titleSmall = text(16, FontWeight.SemiBold),
        bodyLarge = text(16),
        bodyMedium = text(14),
        bodySmall = text(14),
        labelLarge = text(16, FontWeight.SemiBold),
        labelMedium = text(14, FontWeight.SemiBold),
        labelSmall = text(12, FontWeight.SemiBold),
    )
