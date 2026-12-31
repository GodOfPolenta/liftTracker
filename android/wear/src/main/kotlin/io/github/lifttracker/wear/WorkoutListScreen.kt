// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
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
import java.math.RoundingMode
import java.text.NumberFormat
import java.util.Locale

private const val LIST_TOP = 0.11f
private const val LIST_SIDE = 0.07f

/** On a small screen the frame of a row would reach the ring of the rest. */
private const val LIST_SIDE_SMALL = 0.11f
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

/** Characters of a run that fit on a line of the smallest screen. */
private const val LONGEST_WHOLE = 18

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
        val text = listOfNotNull(whole.takeIf { it.isNotEmpty() }, glued).joinToString(JOINED)
        // Too long for a line of a small screen, a single value may go below its load, never apart from its label.
        if (text.length <= LONGEST_WHOLE || run.values.size != 1 || load == null) {
            text
        } else {
            text.replaceFirst("×$JOINED", "× ")
        }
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
        val margin = side * if (side < SMALL_SIDE) LIST_SIDE_SMALL else LIST_SIDE
        // The first item is the count of the sets.
        val current = rows.indexOfFirst { it.current }.coerceAtLeast(0) + 1
        TransformingLazyColumn(
            state = rememberTransformingLazyColumnState(initialAnchorItemIndex = current),
            // Under the time of day, which stays.
            modifier = Modifier.fillMaxSize().padding(top = side * LIST_TOP).clipToBounds(),
            contentPadding =
                PaddingValues(start = margin, end = margin, top = 8.dp, bottom = side * LIST_END),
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
                    if (side < SMALL_SIDE) ICON_SMALL else ICON,
                    Modifier
                        .fillMaxWidth()
                        .transformedHeight(item, spec)
                        .graphicsLayer {
                            with(spec) { with(item) { applyContainerTransformation(scrollProgress) } }
                        },
                )
            }
        }
        state.set?.rest?.let {
            RestRing(it, startAngle = 130f, endAngle = 50f, color = MaterialTheme.colorScheme.primary)
        }
        TopLine(state, side)
    }
}

/** Plain text without a ground: nothing here can be pressed. */
@Composable
private fun Row(
    row: ListRow,
    iconSize: Dp,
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
        Row(
            modifier =
                frame
                    .fillMaxWidth()
                    .padding(start = ROW_SIDE, end = ROW_END, top = 4.dp, bottom = 4.dp)
                    .semantics(mergeDescendants = true) {},
            horizontalArrangement = Arrangement.spacedBy(ICON_GAP),
        ) {
            RowIcon(row, iconSize)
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
                Text(
                    rowText(row),
                    style = MaterialTheme.typography.bodySmall,
                    color = if (row.state == RowState.BEGUN) MaterialTheme.colorScheme.onSurface else muted,
                )
            }
        }
    }
}

/** The icon, or its empty place, with the tick of a done exercise on a black disc at its corner. */
@Composable
private fun RowIcon(
    row: ListRow,
    size: Dp,
) {
    Box(Modifier.padding(top = 1.dp).size(size)) {
        rememberExerciseIcon(row.icon, size)?.let { ExerciseIcon(it, size) }
        if (row.state == RowState.DONE) {
            Box(
                Modifier
                    .align(Alignment.BottomEnd)
                    .offset(x = BADGE_OUT, y = BADGE_OUT)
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
