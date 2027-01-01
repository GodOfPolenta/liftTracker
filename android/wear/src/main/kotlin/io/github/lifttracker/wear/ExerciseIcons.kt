// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.content.res.AssetManager
import android.graphics.ImageDecoder
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.IOException
import kotlin.math.roundToInt

/** Copied into the app at build time from `web/public/exercise-icons`. */
private const val ICONS = "exercise-icons"
private const val CACHED = 24

/** A corner of about a quarter of the side: a circle cuts bars and machines. */
private const val CORNER_PART = 4

private val cache = LruCache<String, ImageBitmap>(CACHED)

/** Whether the app carries an icon of that name, without reading it. */
internal fun hasExerciseIcon(
    assets: AssetManager,
    name: String,
): Boolean =
    try {
        assets.open("$ICONS/$name.jpg").close()
        true
    } catch (_: IOException) {
        false
    }

/** Decoded at the size it is drawn at; null without a file of that name. */
private fun decode(
    assets: AssetManager,
    name: String,
    px: Int,
): ImageBitmap? =
    try {
        ImageDecoder
            .decodeBitmap(ImageDecoder.createSource(assets, "$ICONS/$name.jpg")) { decoder, _, _ ->
                decoder.setTargetSize(px, px)
            }.asImageBitmap()
    } catch (_: IOException) {
        // The phone knows an icon this app does not carry, or the file is broken: no icon.
        null
    }

/** The icon [name] at [size], read off the main thread; null until then and without one. */
@Composable
internal fun rememberExerciseIcon(
    name: String?,
    size: Dp,
): ImageBitmap? {
    if (name == null) return null
    val assets = LocalContext.current.assets
    val px = with(LocalDensity.current) { size.toPx() }.roundToInt().coerceAtLeast(1)
    val key = "$name@$px"
    var icon by remember(key) { mutableStateOf(cache.get(key)) }
    LaunchedEffect(key) {
        if (icon == null) {
            icon = withContext(Dispatchers.IO) { decode(assets, name, px) }?.also { cache.put(key, it) }
        }
    }
    return icon
}

/** On its light ground, square with round corners; what it shows is said by the name beside it. */
@Composable
internal fun ExerciseIcon(
    icon: ImageBitmap,
    size: Dp,
    modifier: Modifier = Modifier,
) {
    Image(
        icon,
        contentDescription = null,
        modifier = modifier.size(size).clip(RoundedCornerShape(size / CORNER_PART)).background(WearColors.stage),
    )
}
