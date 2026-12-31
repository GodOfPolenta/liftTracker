// SPDX-License-Identifier: AGPL-3.0-or-later
@file:Suppress("MatchingDeclarationName") // The theme; WearColors is only its part.

package io.github.lifttracker.wear

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.LocalContentColor
import androidx.wear.compose.material3.LocalTextStyle
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Typography

/** The dark column of `docs/design.md`, on black. */
object WearColors {
    val background = Color(color = 0xFF000000)
    val panel = Color(color = 0xFF212428)
    val line = Color(color = 0xFF30343A)
    val text = Color(color = 0xFFF3F4F5)
    val muted = Color(color = 0xFFA3A9B1)
    val onAction = Color(color = 0xFF121315)
    val accentText = Color(color = 0xFFFF7A60)
    val ok = Color(color = 0xFF4CC38A)
    val warm = Color(color = 0xFFE0B341)
    val danger = Color(color = 0xFFFF8A80)

    /** Behind exercise pictures, light in both themes. */
    val stage = Color(color = 0xFFEEF0F2)
}

private val barlow =
    FontFamily(
        Font(R.font.barlow_400, FontWeight.Normal),
        Font(R.font.barlow_600, FontWeight.SemiBold),
    )

/** Titles and large numbers. */
val BarlowSemiCondensed = FontFamily(Font(R.font.barlow_semi_condensed_700, FontWeight.Bold))

private const val TABULAR = "tnum"

private val colorScheme =
    ColorScheme(
        primary = WearColors.text,
        primaryDim = WearColors.muted,
        primaryContainer = WearColors.panel,
        onPrimary = WearColors.onAction,
        onPrimaryContainer = WearColors.text,
        secondary = WearColors.text,
        secondaryDim = WearColors.muted,
        secondaryContainer = WearColors.panel,
        onSecondary = WearColors.onAction,
        onSecondaryContainer = WearColors.text,
        tertiary = WearColors.muted,
        tertiaryDim = WearColors.muted,
        tertiaryContainer = WearColors.panel,
        onTertiary = WearColors.onAction,
        onTertiaryContainer = WearColors.text,
        surfaceContainerLow = WearColors.panel,
        surfaceContainer = WearColors.panel,
        surfaceContainerHigh = WearColors.panel,
        onSurface = WearColors.text,
        onSurfaceVariant = WearColors.muted,
        outline = WearColors.line,
        outlineVariant = WearColors.line,
        background = WearColors.background,
        onBackground = WearColors.text,
        error = WearColors.danger,
        errorDim = WearColors.danger,
        errorContainer = WearColors.panel,
        onError = WearColors.onAction,
        onErrorContainer = WearColors.danger,
    )

private fun TextStyle.text(weight: FontWeight) =
    copy(fontFamily = barlow, fontWeight = weight, fontFeatureSettings = TABULAR)

private fun TextStyle.title() =
    copy(fontFamily = BarlowSemiCondensed, fontWeight = FontWeight.Bold, fontFeatureSettings = TABULAR)

/** The default sizes of Wear Material 3, in Barlow. */
private fun typography(base: Typography = Typography()) =
    base.copy(
        displayLarge = base.displayLarge.title(),
        displayMedium = base.displayMedium.title(),
        displaySmall = base.displaySmall.title(),
        titleLarge = base.titleLarge.title(),
        titleMedium = base.titleMedium.title(),
        titleSmall = base.titleSmall.text(FontWeight.SemiBold),
        labelLarge = base.labelLarge.text(FontWeight.SemiBold),
        labelMedium = base.labelMedium.text(FontWeight.SemiBold),
        labelSmall = base.labelSmall.text(FontWeight.SemiBold),
        bodyLarge = base.bodyLarge.text(FontWeight.Normal),
        bodyMedium = base.bodyMedium.text(FontWeight.Normal),
        bodySmall = base.bodySmall.text(FontWeight.Normal),
        bodyExtraSmall = base.bodyExtraSmall.text(FontWeight.Normal),
        numeralExtraLarge = base.numeralExtraLarge.title(),
        numeralLarge = base.numeralLarge.title(),
        numeralMedium = base.numeralMedium.title(),
        numeralSmall = base.numeralSmall.title(),
        numeralExtraSmall = base.numeralExtraSmall.title(),
    )

/** The look of the phone and web app on the watch. */
@Composable
fun LiftTrackerWearTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = colorScheme, typography = typography()) {
        // Text without a style of its own is in Barlow too.
        CompositionLocalProvider(
            LocalContentColor provides WearColors.text,
            LocalTextStyle provides LocalTextStyle.current.text(FontWeight.Normal),
            content = content,
        )
    }
}
