// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.lifttracker.app.ui.theme.extraColors
import io.github.lifttracker.app.ui.theme.tabular
import java.util.Locale

private const val HUE_RANGE = 360
private const val AVATAR_TEXT_RATIO = 0.42f

/** Stable hue (0..359) derived from a name. */
fun avatarHue(name: String): Float = Math.floorMod(name.trim().lowercase(Locale.ROOT).hashCode(), HUE_RANGE).toFloat()

/** First letter of the name in upper case, or "?" when blank. */
fun avatarInitial(name: String): String =
    name
        .trim()
        .take(1)
        .uppercase(Locale.getDefault())
        .ifEmpty { "?" }

/** The initial on a panel circle; [highlighted] adds the frame of the current thing. */
@Composable
fun Avatar(
    name: String,
    modifier: Modifier = Modifier,
    size: Dp = 48.dp,
    highlighted: Boolean = false,
) {
    Box(
        modifier =
            modifier
                .size(size)
                .background(panelFill(), CircleShape)
                .then(
                    if (highlighted) {
                        Modifier.border(2.dp, MaterialTheme.colorScheme.onSurface, CircleShape)
                    } else {
                        Modifier
                    },
                ),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            avatarInitial(name),
            style = MaterialTheme.typography.titleLarge,
            fontSize = (size.value * AVATAR_TEXT_RATIO).sp,
        )
    }
}

/** A result: the number large, its label below. */
@Composable
fun StatCard(
    value: String,
    label: String,
    icon: ImageVector,
    modifier: Modifier = Modifier,
) {
    Panel(modifier) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(20.dp))
            Text(value, style = MaterialTheme.typography.displaySmall.tabular())
            Text(
                label,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

enum class StatusTone { SUCCESS, WARNING, ERROR, NEUTRAL, INFO }

@Composable
private fun toneColor(tone: StatusTone) =
    when (tone) {
        StatusTone.SUCCESS -> MaterialTheme.extraColors.ok
        StatusTone.WARNING -> MaterialTheme.extraColors.warm
        StatusTone.ERROR -> MaterialTheme.colorScheme.error
        StatusTone.INFO, StatusTone.NEUTRAL -> MaterialTheme.colorScheme.onSurfaceVariant
    }

/** Small pill with an optional icon; the colour carries the state, the text names it. */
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
                .background(panelFill(), CircleShape)
                .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (icon != null) Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(16.dp))
        Text(text, color = color, style = MaterialTheme.typography.labelMedium)
    }
}

/** A [StatusChip] that can be tapped, with a full-size touch target. */
@Composable
fun StatusChipButton(
    text: String,
    tone: StatusTone,
    icon: ImageVector,
    onClickLabel: String,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier.heightIn(min = 48.dp).clickable(onClickLabel = onClickLabel, onClick = onClick),
        contentAlignment = Alignment.CenterStart,
    ) {
        StatusChip(text, tone, icon = icon)
    }
}

/** Section title used above groups of rows. */
@Composable
fun SectionTitle(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text,
        style = MaterialTheme.typography.titleMedium,
        modifier = modifier.fillMaxWidth(),
    )
}
