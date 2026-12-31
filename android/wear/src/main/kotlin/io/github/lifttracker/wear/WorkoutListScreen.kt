// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnState
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight
import io.github.lifttracker.core.watch.ListRow
import io.github.lifttracker.core.watch.ListRun
import io.github.lifttracker.core.watch.RowState
import io.github.lifttracker.core.watch.RunValue
import io.github.lifttracker.core.watch.WatchView
import kotlinx.coroutines.flow.first
import java.math.RoundingMode
import java.text.NumberFormat
import java.util.Locale

private const val LIST_SIDE = 0.07f

/** On a small screen the frame of a row would reach the ring of the rest. */
private const val LIST_SIDE_SMALL = 0.11f

/** At the end of a row, where there is no icon, a small screen needs less. */
private val LIST_END_MARGIN_SMALL = 12.dp
private val ROW_END_SMALL = 6.dp

/** Behind the heart rate and the time of day, fading to nothing towards the rows. */
private val TOP_FADE = 36.dp
private const val FADE_SOLID = 0.68f

/** Where the count of the sets starts, clear of what fades. */
private val COUNT_TOP = 32.dp

/** How far down the screen the exercise to do may be pushed by the count. */
private const val CURRENT_LOWEST = 0.82f

/** The ring of the rest and a little air. */
private val RING_ROOM = 9.dp
private val SMALL_SIDE = 200.dp

/** Room under the last row, so that it too can be opened on in the middle. */
private const val LIST_END = 0.3f
private val ICON = 32.dp

/** On a small screen, so that the names keep their two lines. */
private val ICON_SMALL = 28.dp
private val ICON_GAP = 6.dp
private val ROW_END = 8.dp
private val BADGE = 16.dp
private val BADGE_OUT = 3.dp
private val ROW_SIDE = 6.dp
private val TICK = 12.dp
private val FRAME = 1.5.dp
private val CORNER = 14.dp

/** Kept on one line with what follows: a number and its unit, the last value and its label. */
private const val JOINED = "\u00A0"

/** A line does not break at a dash of a range either. */
private const val GLUE = "\u2060"

/** The list of the workout while it is open. */
data class ListOpening(
    val workoutId: String,
    /** End of the rest running while it is open; null without one. */
    val restEndMs: Long? = null,
) {
    /** As it goes on at [nowMs], or null when it closes by itself. */
    fun at(
        view: WatchView?,
        ambient: Boolean,
        nowMs: Long,
    ): ListOpening? {
        val restOver = restEndMs != null && nowMs >= restEndMs
        return if (ambient || view?.workout?.id != workoutId || restOver) null else of(view, nowMs)
    }

    companion object {
        /** With every set done the rest is not shown, so it does not close it either. */
        fun of(
            view: WatchView,
            nowMs: Long,
        ) = ListOpening(view.workout.id, view.restEndMs?.takeIf { view.current != null && it > nowMs })
    }
}

/** Opens the list; null where there is none. */
internal val LocalOpenList = staticCompositionLocalOf<(() -> Unit)?> { null }

/** For a screen reader, which cannot swipe: an action of its own on what the screen says. */
@Composable
internal fun Modifier.offersList(): Modifier {
    val open = LocalOpenList.current ?: return this
    val label = stringResource(R.string.list_open)
    return semantics(mergeDescendants = true) {
        customActions =
            listOf(
                CustomAccessibilityAction(label) {
                    open()
                    true
                },
            )
    }
}

/** "60 kg × 8, 8 reps", each load on a line of its own, numbers with the decimal mark of [locale]. */
fun runsText(
    runs: List<ListRun>,
    locale: Locale,
): String {
    val number = NumberFormat.getNumberInstance(locale).apply { isGroupingUsed = false }
    return runs.joinToString("\n") { run ->
        val values = valuesText(run, locale)
        val load = run.load?.let { listOfNotNull(number.format(it), run.unit).joinToString(JOINED) }
        val glued = run.repsLabel?.replace(" ", JOINED)
        val whole = listOfNotNull(load, values.takeIf { it.isNotEmpty() }).joinToString("$JOINED×$JOINED")
        listOfNotNull(whole.takeIf { it.isNotEmpty() }, glued).joinToString(JOINED)
    }
}

/** Without a label after them the last value goes with the one before, so that it is not left alone. */
private fun valuesText(
    run: ListRun,
    locale: Locale,
): String {
    val values = run.values.map { valueText(it, locale) }
    if (values.size < 2 || run.repsLabel != null) return values.joinToString(", ")
    return values.dropLast(1).joinToString(", ") + ",$JOINED" + values.last()
}

private fun valueText(
    value: RunValue,
    locale: Locale,
): String =
    when (value) {
        is RunValue.Reps -> value.reps.toString()
        is RunValue.Target -> value.text.replace("–", "–$GLUE")
        is RunValue.Seconds -> clockText(value.seconds.toLong())
        is RunValue.Distance -> {
            val number =
                NumberFormat.getNumberInstance(locale).apply {
                    maximumFractionDigits = 2
                    roundingMode = RoundingMode.HALF_UP
                }
            val unitM = value.unitM?.takeIf { it > 0 } ?: KILOMETRE_M
            number.format(value.metres / unitM) + JOINED + (value.label ?: KILOMETRE_LABEL)
        }
    }

/** The detail of a row: where it goes, and how large. */
data class DetailFit(
    val text: String,
    /** Under the icon, at the width of the row, instead of beside it. */
    val below: Boolean,
    /** Index of the size, the first the usual one. */
    val size: Int,
)

/**
 * No line of [text] breaks: beside the icon if every one fits there, else all under it, where the count goes on a line
 * of its own before the text gets smaller. [fits] says whether a line, at one of the [sizes], fits under the icon
 * or beside it.
 */
fun detailFit(
    text: String,
    sizes: Int,
    fits: (line: String, size: Int, below: Boolean) -> Boolean,
): DetailFit {
    fun all(
        lines: String,
        size: Int,
        below: Boolean,
    ) = lines.split('\n').all { fits(it, size, below) }
    if (all(text, 0, false)) return DetailFit(text, below = false, size = 0)
    val apart =
        if (all(text, 0, true)) text else text.replace("$JOINED· ", "\n").replace(": ", ":\n")
    val size = (0 until sizes).firstOrNull { all(apart, it, true) } ?: (sizes - 1)
    return DetailFit(apart, below = true, size = size)
}

/** The line under the name of an exercise. */
@Composable
private fun rowText(row: ListRow): String {
    val runs = runsText(row.runs, LocalConfiguration.current.locales[0])
    val sets = pluralStringResource(R.plurals.complete_sets, row.setsTotal, row.setsTotal)
    // With more than one load, the count stands on a line of its own as each load does.
    val several = row.runs.size > 1
    return when (row.state) {
        RowState.DONE -> runs.ifEmpty { sets }
        RowState.BEGUN -> {
            val begun = pluralStringResource(R.plurals.list_begun, row.setsDone, row.setsDone, row.setsTotal)
            when {
                runs.isEmpty() -> begun
                several -> "$begun:\n$runs"
                else -> "$begun: $runs"
            }
        }
        RowState.TO_DO ->
            when {
                runs.isEmpty() -> sets
                several -> "$sets:\n$runs"
                else -> "$sets$JOINED· $runs"
            }
    }
}

/** The whole workout, only to look at: opened on the exercise to do, scrolled with the crown and the finger. */
@Composable
fun WorkoutListContent(
    state: WorkoutScreenState,
    rows: List<ListRow>,
) {
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black)) {
        val side: Dp = maxWidth
        // Rows shrink towards the edge of a round screen.
        val spec = rememberTransformationSpec()
        val small = side < SMALL_SIDE
        val margin = side * if (small) LIST_SIDE_SMALL else LIST_SIDE
        val endMargin = if (small) LIST_END_MARGIN_SMALL else margin
        val rowEnd = if (small) ROW_END_SMALL else ROW_END
        val inner = side - margin - endMargin - ROW_SIDE - rowEnd
        // The first item is the count of the sets.
        val current = rows.indexOfFirst { it.current }.coerceAtLeast(0) + 1
        val listState = rememberTransformingLazyColumnState(initialAnchorItemIndex = current)
        ShowsCountWhole(listState, current)
        TransformingLazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize(),
            contentPadding =
                PaddingValues(start = margin, end = endMargin, top = COUNT_TOP, bottom = side * LIST_END),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            item {
                Text(
                    pluralStringResource(
                        R.plurals.finish_sets_done,
                        state.doneSets,
                        state.doneSets,
                        state.totalSets,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                )
            }
            items(rows, key = { it.exercise }) { row ->
                val item = this
                Row(
                    row,
                    if (small) ICON_SMALL else ICON,
                    RowWidth(inner, rowEnd),
                    side.takeIf { state.set?.rest != null },
                    Modifier
                        .fillMaxWidth()
                        .transformedHeight(item, spec)
                        .graphicsLayer {
                            with(spec) { with(item) { applyContainerTransformation(scrollProgress) } }
                        },
                )
            }
        }
        // Under the time of day, which stays: nothing runs into it.
        Box(
            Modifier
                .fillMaxWidth()
                .height(TOP_FADE)
                .background(
                    Brush.verticalGradient(0f to Color.Black, FADE_SOLID to Color.Black, 1f to Color.Transparent),
                ),
        )
        state.set?.rest?.let {
            RestRing(it, startAngle = 130f, endAngle = 50f, color = MaterialTheme.colorScheme.primary)
        }
        TopLine(state, side)
    }
}

/**
 * Once, on opening: the count of the sets is not left half under the time of day, as long as the exercise to do, the
 * item [current], stays well on the screen. Else the count stays behind the fade.
 */
@Composable
private fun ShowsCountWhole(
    list: TransformingLazyColumnState,
    current: Int,
) {
    val top = with(LocalDensity.current) { COUNT_TOP.toPx() }
    LaunchedEffect(list) {
        val items = snapshotFlow { list.layoutInfo.visibleItems }.first { it.isNotEmpty() }
        val count = items.firstOrNull { it.index == 0 } ?: return@LaunchedEffect
        val row = items.firstOrNull { it.index == current } ?: return@LaunchedEffect
        val under = top - count.offset
        val lowest = list.layoutInfo.viewportSize.height * CURRENT_LOWEST
        val fits = row.offset + row.transformedHeight + under <= lowest
        if (under > 0 && count.offset + count.transformedHeight > 0 && fits) list.scrollBy(-under)
    }
}

/**
 * While a rest goes round the edge, an icon of a row scrolled towards it ends short of it: the circle is that of the
 * screen of diameter [screen].
 */
@Composable
private fun Modifier.insideRing(screen: Dp?): Modifier {
    if (screen == null) return this
    var at by remember { mutableStateOf(Offset.Zero) }
    return onGloballyPositioned { at = it.positionInRoot() }
        .drawWithContent {
            val middle = screen.toPx() / 2
            val circle = Path().apply { addOval(Rect(Offset(middle, middle) - at, middle - RING_ROOM.toPx())) }
            clipPath(circle) { this@drawWithContent.drawContent() }
        }
}

/** The width inside a row, and what is left free at its end. */
private data class RowWidth(
    val inner: Dp,
    val end: Dp,
)

/** Plain text without a ground: nothing here can be pressed. */
@Composable
private fun Row(
    row: ListRow,
    iconSize: Dp,
    width: RowWidth,
    ringAround: Dp?,
    modifier: Modifier,
) {
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    Column(modifier) {
        row.heading?.let {
            Text(
                it,
                modifier = Modifier.padding(start = ROW_SIDE + iconSize + ICON_GAP, top = 2.dp),
                style = MaterialTheme.typography.bodySmall,
                color = muted,
                maxLines = 1,
            )
        }
        val frame =
            if (row.current) Modifier.border(FRAME, muted, RoundedCornerShape(CORNER)) else Modifier
        val detail = rowDetail(row, width.inner, width.inner - iconSize - ICON_GAP)
        val style = detail.first
        val fit = detail.second
        val line: @Composable () -> Unit = {
            Text(
                fit.text,
                style = style,
                color = if (row.state == RowState.BEGUN) MaterialTheme.colorScheme.onSurface else muted,
            )
        }
        Column(
            modifier =
                frame
                    .fillMaxWidth()
                    .padding(start = ROW_SIDE, end = width.end, top = 4.dp, bottom = 4.dp)
                    .semantics(mergeDescendants = true) {},
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(ICON_GAP)) {
                RowIcon(row, iconSize, Modifier.insideRing(ringAround))
                Column(Modifier.weight(1f)) {
                    Text(
                        buildAnnotatedString {
                            row.place?.let { withStyle(SpanStyle(color = muted)) { append(it + JOINED) } }
                            append(row.name)
                        },
                        style = MaterialTheme.typography.titleSmall.copy(fontSize = 15.sp, lineHeight = 17.sp),
                        fontFamily = BarlowSemiCondensed,
                        fontWeight = FontWeight.Bold,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (!fit.below) line()
                }
            }
            if (fit.below) line()
        }
    }
}

/** The text under the name of a row, and the style it fits with. */
@Composable
private fun rowDetail(
    row: ListRow,
    full: Dp,
    beside: Dp,
): Pair<TextStyle, DetailFit> {
    val usual = MaterialTheme.typography.bodySmall
    val styles = listOf(usual, usual.copy(fontSize = 11.sp), usual.copy(fontSize = 10.sp))
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val fit =
        detailFit(rowText(row), styles.size) { line, size, below ->
            val room = with(density) { (if (below) full else beside).roundToPx() }
            measurer.measure(line, styles[size], softWrap = false, maxLines = 1).size.width <= room
        }
    return styles[fit.size] to fit
}

/** The icon, or its empty place, with the tick of a done exercise on a black disc at its corner. */
@Composable
private fun RowIcon(
    row: ListRow,
    size: Dp,
    modifier: Modifier,
) {
    Box(modifier.padding(top = 1.dp).size(size)) {
        val icon = rememberExerciseIcon(row.icon, size)
        icon?.let { ExerciseIcon(it, size) }
        if (row.state == RowState.DONE) {
            // At the corner of the icon; alone, in the middle of its place.
            val corner = Modifier.align(Alignment.BottomEnd).offset(x = BADGE_OUT, y = BADGE_OUT)
            Box(
                (if (icon == null) Modifier.align(Alignment.Center) else corner)
                    .size(BADGE)
                    .background(Color.Black, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    painterResource(R.drawable.ic_check),
                    contentDescription = stringResource(R.string.list_done),
                    modifier = Modifier.size(TICK),
                    tint = WearColors.ok,
                )
            }
        }
    }
}
