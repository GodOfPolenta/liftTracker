// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.theme

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

// The colour table of docs/design.md: black on white or white on black, no brand colour.

/** One column of the table. */
private class Palette(
    val background: Color,
    val panel: Color,
    val line: Color,
    val text: Color,
    val muted: Color,
    val danger: Color,
)

private val Light =
    Palette(
        background = Color(0xFFFFFFFF),
        panel = Color(0xFFEEF0F2),
        line = Color(0xFFDFE2E6),
        text = Color(0xFF15171A),
        muted = Color(0xFF5D636B),
        danger = Color(0xFFB3261E),
    )

private val Dark =
    Palette(
        background = Color(0xFF121315),
        panel = Color(0xFF212428),
        line = Color(0xFF30343A),
        text = Color(0xFFF3F4F5),
        muted = Color(0xFFA3A9B1),
        danger = Color(0xFFFF8A80),
    )

/** Every slot is set, so that no Material default (purple) shows through. */
private fun ColorScheme.from(p: Palette): ColorScheme =
    copy(
        primary = p.text,
        onPrimary = p.background,
        primaryContainer = p.panel,
        onPrimaryContainer = p.text,
        inversePrimary = p.background,
        secondary = p.text,
        onSecondary = p.background,
        secondaryContainer = p.panel,
        onSecondaryContainer = p.text,
        tertiary = p.muted,
        onTertiary = p.background,
        tertiaryContainer = p.panel,
        onTertiaryContainer = p.text,
        error = p.danger,
        onError = p.background,
        errorContainer = p.panel,
        onErrorContainer = p.danger,
        background = p.background,
        onBackground = p.text,
        surface = p.background,
        onSurface = p.text,
        surfaceVariant = p.panel,
        onSurfaceVariant = p.muted,
        surfaceTint = p.background,
        inverseSurface = p.text,
        inverseOnSurface = p.background,
        outline = p.line,
        outlineVariant = p.line,
        surfaceBright = p.background,
        surfaceDim = p.background,
        surfaceContainerLowest = p.panel,
        surfaceContainerLow = p.panel,
        surfaceContainer = p.panel,
        surfaceContainerHigh = p.panel,
        surfaceContainerHighest = p.panel,
    )

val LightColors = lightColorScheme().from(Light)

val DarkColors = darkColorScheme().from(Dark)

/** Meanings Material has no slot for. */
@Immutable
data class ExtraColors(
    /** Worked muscles and lines of a chart. */
    val accent: Color,
    /** A new record, rest that is over. */
    val accentText: Color,
    /** Tick of a done set, success. */
    val ok: Color,
    /** Warm-up sets, rest longer than planned. */
    val warm: Color,
)

val LightExtraColors =
    ExtraColors(
        accent = Color(0xFFE2321A),
        accentText = Color(0xFFC22A14),
        ok = Color(0xFF177A4C),
        warm = Color(0xFF8A5A00),
    )

val DarkExtraColors =
    ExtraColors(
        accent = Color(0xFFF0432A),
        accentText = Color(0xFFFF7A60),
        ok = Color(0xFF4CC38A),
        warm = Color(0xFFE0B341),
    )

internal val LocalExtraColors = staticCompositionLocalOf { LightExtraColors }
