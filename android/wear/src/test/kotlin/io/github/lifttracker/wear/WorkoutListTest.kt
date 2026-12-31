// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.ListRun
import io.github.lifttracker.core.watch.NextExercise
import io.github.lifttracker.core.watch.RunValue
import io.github.lifttracker.core.watch.SnapshotExercise
import io.github.lifttracker.core.watch.SnapshotSet
import io.github.lifttracker.core.watch.SnapshotWorkout
import io.github.lifttracker.core.watch.WatchView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Locale

class WorkoutListTest {
    private val workout =
        SnapshotWorkout(
            "w",
            "Push",
            null,
            emptyList(),
            listOf(
                SnapshotExercise("Press", true, "kg", "reps", null),
                SnapshotExercise("Pull-up", false, "", "reps", null, group = "Superset A2"),
            ),
            listOf(
                SnapshotSet("a", 0, "1/1", "normal", null, 20.0, 10, 90, false),
                SnapshotSet("b", 1, "1/1", "normal", null, null, 8, 90, false),
            ),
        )
    private val view = WatchView(workout, 0, 100_000L, 90, null)

    /** A space that does not break a line. */
    private fun text(value: String) = value.replace('_', '\u00A0')

    @Test
    fun runsAreSaidOnTheirOwnLinesWithTheDecimalMarkOfTheLanguage() {
        val runs =
            listOf(
                ListRun(22.5, "kg", listOf(RunValue.Reps(10), RunValue.Reps(9)), "rip."),
                ListRun(20.0, "kg", emptyList(), null),
                ListRun(null, null, listOf(RunValue.Target("8–10")), "rip. per lato"),
            )
        assertEquals(
            text("22,5_kg_×_10, 9_rip.\n20_kg\n8–\u206010_rip._per_lato"),
            runsText(runs, Locale.ITALY),
        )
    }

    @Test
    fun aLoadStaysOnOneLineHoweverLongItIs() {
        val one = ListRun(102.5, "kg", listOf(RunValue.Reps(12)), "reps each side")
        assertEquals(text("102.5_kg_×_12_reps_each_side"), runsText(listOf(one), Locale.UK))
        val more = ListRun(60.0, "kg", List(5) { RunValue.Reps(10) }, "reps")
        assertEquals(text("60_kg_×_10, 10, 10, 10, 10_reps"), runsText(listOf(more), Locale.UK))
    }

    @Test
    fun timesAndDistancesHaveNoLabelAndTheLastIsNotLeftAlone() {
        val goals =
            listOf(
                ListRun(10.0, "kg", listOf(RunValue.Seconds(60), RunValue.Seconds(60), RunValue.Seconds(45)), null),
                ListRun(null, null, listOf(RunValue.Distance(2_500.0, "km", 1_000.0)), null),
            )
        assertEquals(text("10_kg_×_1:00, 1:00,_0:45\n2.5_km"), runsText(goals, Locale.UK))
        assertEquals("", runsText(emptyList(), Locale.UK))
    }

    @Test
    fun theDetailGoesUnderTheIconWhenALineWouldBreakThenGetsSmaller() {
        // Characters that fit beside the icon and under it, at two sizes.
        fun fit(
            line: String,
            size: Int,
            below: Boolean,
        ) = line.length <= (if (below) 20 else 10) + size * 4
        assertEquals(DetailFit("8 reps\n9 reps", below = false, size = 0), detailFit("8 reps\n9 reps", 2, ::fit))
        assertEquals(DetailFit("60 kg × 8 reps", below = true, size = 0), detailFit("60 kg × 8 reps", 2, ::fit))
        assertEquals(
            DetailFit("3 sets\n102.5 kg × 12 reps", below = true, size = 0),
            detailFit(text("3 sets_· 102.5 kg × 12 reps"), 2, ::fit),
        )
        assertEquals(1, detailFit("102.5 kg × 12 reps each", 2, ::fit).size)
    }

    @Test
    fun theListClosesWhenTheRunningRestEnds() {
        val open = ListOpening.of(view, 50_000L)
        assertEquals(open, open.at(view, false, 99_999L))
        assertNull(open.at(view, false, 100_000L))
        // Gone on the watch at the moment it ends, the rest has still ended.
        assertNull(open.at(view.copy(restEndMs = null), false, 100_000L))
    }

    @Test
    fun aRestOverWhenOpenedOrTakenAwayBeforeItsEndDoesNotCloseIt() {
        val late = ListOpening.of(view, 200_000L)
        assertEquals(late, late.at(view, false, 300_000L))
        val skipped = ListOpening.of(view, 50_000L).at(view.copy(restEndMs = null), false, 60_000L)
        assertEquals(ListOpening("w"), skipped?.at(view.copy(restEndMs = null), false, 200_000L))
        // With every set done no rest is shown.
        assertEquals(ListOpening("w"), ListOpening.of(view.copy(current = null), 50_000L))
    }

    @Test
    fun theListClosesWithTheWristDownAndWithTheWorkout() {
        val open = ListOpening.of(view, 50_000L)
        assertNull(open.at(view, true, 50_000L))
        assertNull(open.at(null, false, 50_000L))
        assertNull(open.at(view.copy(workout = workout.copy(id = "x")), false, 50_000L))
    }

    @Test
    fun theListIsShownOnlyDuringAWorkoutAndAfterTheQuestion() {
        val state = WorkoutScreenState(true, null, false, UndoButton.NONE, canFinish = true)

        fun screen(
            state: WorkoutScreenState,
            ambient: Boolean = false,
            asked: Boolean = false,
        ) = watchScreen(ambient, state, asked, null, true, listOpen = true)
        assertEquals(WatchScreen.WORKOUT_LIST, screen(state))
        assertEquals(WatchScreen.WORKOUT_LIST, screen(state.copy(canFinish = false)))
        assertEquals(WatchScreen.QUESTION, screen(state, asked = true))
        assertEquals(WatchScreen.AMBIENT_WORKOUT, screen(state, ambient = true))
        assertEquals(WatchScreen.NO_ROUTINES, screen(state.copy(hasWorkout = false)))
    }

    @Test
    fun oneHintAtATimeAndTheButtonWaitsAfterTheListClosedByItself() {
        val own = view.copy(own = true)

        fun state(
            status: WorkoutState,
            elapsed: Long,
        ) = workoutScreenState(status.copy(view = own), 0, elapsed)
        val finish = WorkoutState(hintAtElapsedMs = 1_000L)
        assertEquals(true, state(finish, 2_000L).hint)
        assertEquals(false, state(finish, 2_000L).listHint)
        val list = finish.copy(hintOfList = true)
        assertEquals(false, state(list, 2_000L).hint)
        assertEquals(true, state(list, 2_000L).listHint)
        assertEquals(false, state(list, 1_000L + HINT_MS).listHint)
        val closed = WorkoutState(listClosedAtElapsedMs = 1_000L)
        assertEquals(true, state(closed, 1_000L + TAP_GUARD_MS - 1).listJustClosed)
        assertEquals(false, state(closed, 1_000L + TAP_GUARD_MS).listJustClosed)
        assertEquals(NextExercise("A2", "Pull-up"), state(closed, 0).set?.next)
    }
}
