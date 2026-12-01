// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.lifttracker.app.ui.theme.tabular
import java.util.Locale

private const val HUE_RANGE = 360
private const val AVATAR_SATURATION = 0.55f
private const val AVATAR_VALUE = 0.62f
private const val CHIP_BACKGROUND_ALPHA = 0.16f
private const val AVATAR_TEXT_RATIO = 0.42f

/** Stable hue (0..359) derived from a name, so each profile keeps its own colour. */
fun avatarHue(name: String): Float = Math.floorMod(name.trim().lowercase(Locale.ROOT).hashCode(), HUE_RANGE).toFloat()

/** First letter of the name in upper case, or "?" when blank. */
fun avatarInitial(name: String): String =
    name
        .trim()
        .take(1)
        .uppercase(Locale.getDefault())
        .ifEmpty { "?" }

@Composable
fun Avatar(
    name: String,
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
    highlighted: Boolean = false,
) {
    val base = Color.hsv(avatarHue(name), AVATAR_SATURATION, AVATAR_VALUE)
    Box(
        modifier =
            modifier
                .size(size)
                .background(base, CircleShape)
                .then(
                    if (highlighted) {
                        Modifier.border(3.dp, MaterialTheme.colorScheme.primary, CircleShape)
                    } else {
                        Modifier
                    },
                ),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            avatarInitial(name),
            color = Color.White,
            style = MaterialTheme.typography.titleLarge,
            fontSize = (size.value * AVATAR_TEXT_RATIO).sp,
        )
    }
}

@Composable
fun StatCard(
    value: String,
    label: String,
    icon: ImageVector,
    modifier: Modifier = Modifier,
) {
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh),
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Icon(
                icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(20.dp),
            )
            Text(value, style = MaterialTheme.typography.headlineMedium.tabular())
            Text(
                label,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

enum class StatusTone { SUCCESS, WARNING, ERROR, NEUTRAL, INFO }

@Composable
private fun toneColor(tone: StatusTone): Color {
    val scheme = MaterialTheme.colorScheme
    val dark = scheme.background.luminance() < 0.5f
    return when (tone) {
        StatusTone.SUCCESS -> if (dark) Color(0xFF5BDB8A) else Color(0xFF1B7F3B)
        StatusTone.WARNING -> if (dark) Color(0xFFFFC857) else Color(0xFF8A5A00)
        StatusTone.ERROR -> scheme.error
        StatusTone.INFO -> scheme.secondary
        StatusTone.NEUTRAL -> scheme.onSurfaceVariant
    }
}

/** Small coloured pill with an optional icon; the colour carries the state, the text names it. */
@Composable
fun StatusChip(
    text: String,
    tone: StatusTone,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
) {
    val color = toneColor(tone)
    Row(
        modifier =
            modifier
                .background(color.copy(alpha = CHIP_BACKGROUND_ALPHA), RoundedCornerShape(50))
                .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (icon != null) Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(16.dp))
        Text(text, color = color, style = MaterialTheme.typography.labelMedium)
    }
}

/** Section title used above groups of cards. */
@Composable
fun SectionTitle(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text,
        style = MaterialTheme.typography.titleMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = modifier.fillMaxWidth(),
    )
}
