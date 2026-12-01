// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.theme

import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.ui.graphics.Color

// Brand: graphite/navy surfaces, energetic orange primary, teal secondary.
private val Orange = Color(0xFFFF7A2F)
private val OrangeDark = Color(0xFFB84A00)
private val OrangeContainerDark = Color(0xFF7A3410)
private val OrangeContainerLight = Color(0xFFFFDBC8)
private val Teal = Color(0xFF3DD6D0)
private val TealDark = Color(0xFF00696A)
private val TealContainerDark = Color(0xFF0F4D4B)
private val TealContainerLight = Color(0xFFA6F0EC)
private val Amber = Color(0xFFFFC857)
private val AmberDark = Color(0xFF7A5900)
private val AmberContainerDark = Color(0xFF5A4200)
private val AmberContainerLight = Color(0xFFFFE8B0)

val DarkColors =
    darkColorScheme(
        primary = Orange,
        onPrimary = Color(0xFF3A1500),
        primaryContainer = OrangeContainerDark,
        onPrimaryContainer = OrangeContainerLight,
        secondary = Teal,
        onSecondary = Color(0xFF00201F),
        secondaryContainer = TealContainerDark,
        onSecondaryContainer = TealContainerLight,
        tertiary = Amber,
        onTertiary = Color(0xFF3B2A00),
        tertiaryContainer = AmberContainerDark,
        onTertiaryContainer = AmberContainerLight,
        error = Color(0xFFFF6B6B),
        onError = Color(0xFF3F0003),
        errorContainer = Color(0xFF7A1F24),
        onErrorContainer = Color(0xFFFFDAD6),
        background = Color(0xFF0E1320),
        onBackground = Color(0xFFE3E6F0),
        surface = Color(0xFF0E1320),
        onSurface = Color(0xFFE3E6F0),
        surfaceVariant = Color(0xFF2A3247),
        onSurfaceVariant = Color(0xFFB9C0D4),
        outline = Color(0xFF7F879C),
        outlineVariant = Color(0xFF2F384D),
        surfaceContainerLowest = Color(0xFF090D17),
        surfaceContainerLow = Color(0xFF131A2B),
        surfaceContainer = Color(0xFF172033),
        surfaceContainerHigh = Color(0xFF1E283D),
        surfaceContainerHighest = Color(0xFF263149),
    )

val LightColors =
    lightColorScheme(
        primary = OrangeDark,
        onPrimary = Color.White,
        primaryContainer = OrangeContainerLight,
        onPrimaryContainer = Color(0xFF3A1500),
        secondary = TealDark,
        onSecondary = Color.White,
        secondaryContainer = TealContainerLight,
        onSecondaryContainer = Color(0xFF00201F),
        tertiary = AmberDark,
        onTertiary = Color.White,
        tertiaryContainer = AmberContainerLight,
        onTertiaryContainer = Color(0xFF261A00),
        error = Color(0xFFBA1A1A),
        onError = Color.White,
        errorContainer = Color(0xFFFFDAD6),
        onErrorContainer = Color(0xFF410002),
        background = Color(0xFFF6F7FB),
        onBackground = Color(0xFF171B26),
        surface = Color(0xFFF6F7FB),
        onSurface = Color(0xFF171B26),
        surfaceVariant = Color(0xFFE0E4F0),
        onSurfaceVariant = Color(0xFF444B5E),
        outline = Color(0xFF747B8F),
        outlineVariant = Color(0xFFC5CADA),
        surfaceContainerLowest = Color.White,
        surfaceContainerLow = Color(0xFFF0F2F9),
        surfaceContainer = Color(0xFFEAEDF6),
        surfaceContainerHigh = Color(0xFFE4E8F2),
        surfaceContainerHighest = Color(0xFFDEE2EE),
    )
