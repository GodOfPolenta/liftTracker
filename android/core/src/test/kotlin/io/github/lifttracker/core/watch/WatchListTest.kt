// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

@Suppress("TooManyFunctions") // One per case of the contract.
class WatchListTest {
    private val bench = SnapshotExercise("Bench", true, "kg per hand", "reps", null, group = "Superset A1")
    private val pullUp = SnapshotExercise("Pull-up", false, "", "reps", null, group = "Superset A2")
    private val raise = SnapshotExercise("Raise", true, "kg", "reps", null)

    private fun set(
        id: String,
        ex: Int,
        load: Double? = 22.0,
        reps: Int? = 10,
        done: Boolean = false,
        target: String? = null,
        goalS: Int? = null,
    ) = SnapshotSet(id, ex, id, "normal", target, load, reps, 90, done, goalS = goalS)

    private fun workout(
        exercises: List<SnapshotExercise>,
        sets: List<SnapshotSet>,
    ) = SnapshotWorkout("w", "Push", null, emptyList(), exercises, sets)

    private fun view(
        exercises: List<SnapshotExercise>,
        vararg sets: SnapshotSet,
    ) = WatchWorkout.view(WatchSnapshot(emptyMap(), workout(exercises, sets.toList())), EventQueue(), ME)!!

    private fun reps(vararg values: Int) = values.map { RunValue.Reps(it) }

    private val superset =
        listOf(
            set("a1", 0, done = true),
            set("b1", 1, load = null, reps = 8, done = true),
            set("a2", 0),
            set("b2", 1, load = null, reps = 8),
            set("c1", 2, load = 8.0, reps = 12, target = "12–15"),
            set("c2", 2, load = 8.0, reps = 12, target = "12–15"),
        )

    @Test
    fun `in a superset the next exercise is the other one, with its place`() {
        val exercises = listOf(bench, pullUp, raise)
        assertEquals(NextExercise("A2", "Pull-up"), WatchList.next(view(exercises, *superset.toTypedArray())))
        // The last round: after it comes an exercise on its own.
        val later = superset.map { if (it.id == "a2") it.copy(done = true) else it }
        assertEquals(NextExercise(null, "Raise"), WatchList.next(view(exercises, *later.toTypedArray())))
    }

    @Test
    fun `nothing is said before a set of the same exercise, at the last one or when all are done`() {
        assertNull(WatchList.next(view(listOf(raise), set("a", 0), set("b", 0))))
        assertNull(WatchList.next(view(listOf(raise), set("a", 0))))
        assertNull(WatchList.next(view(listOf(raise), set("a", 0, done = true))))
        assertNull(WatchList.next(view(listOf(raise), set("x:right", 0), set("x:left", 0))))
    }

    @Test
    fun `a superset has one heading, places, and the row of the set to do is the current one`() {
        val rows = WatchList.rows(view(listOf(bench, pullUp, raise), *superset.toTypedArray()))
        assertEquals(listOf("Superset A", null, null), rows.map { it.heading })
        assertEquals(listOf("A1", "A2", null), rows.map { it.place })
        assertEquals(listOf(RowState.BEGUN, RowState.BEGUN, RowState.TO_DO), rows.map { it.state })
        assertEquals(listOf(true, false, false), rows.map { it.current })
        assertEquals(listOf(1, 1, 0), rows.map { it.setsDone })
        assertEquals(listOf(2, 2, 2), rows.map { it.setsTotal })
        assertEquals(listOf(ListRun(22.0, "kg", reps(10), "reps")), rows[0].runs)
        assertEquals(listOf(ListRun(null, null, reps(8), "reps")), rows[1].runs)
        // All alike: said once, with the target.
        assertEquals(listOf(ListRun(8.0, "kg", listOf(RunValue.Target("12–15")), "reps")), rows[2].runs)
    }

    @Test
    fun `warm-ups are left out unless there is nothing else`() {
        val rows =
            WatchList.rows(
                view(
                    listOf(raise, raise),
                    set("w", 0, load = 10.0, done = true).copy(type = "warmup"),
                    set("a", 0),
                    set("x", 1, load = 10.0).copy(type = "warmup"),
                ),
            )
        assertEquals(RowState.TO_DO, rows[0].state)
        assertEquals(1, rows[0].setsTotal)
        assertEquals(true, rows[0].current)
        assertEquals(listOf(ListRun(10.0, "kg", reps(10), "reps")), rows[1].runs)
    }

    @Test
    fun `sets with the same load next to each other are a run`() {
        val rows =
            WatchList.rows(
                view(
                    listOf(raise),
                    set("a", 0, load = 60.0, reps = 8, done = true),
                    set("b", 0, load = 60.0, reps = 8, done = true),
                    set("c", 0, load = 65.0, reps = 6, done = true),
                    set("d", 0, load = 60.0, reps = 5, done = true),
                ),
            )
        assertEquals(RowState.DONE, rows[0].state)
        assertEquals(
            listOf(
                ListRun(60.0, "kg", reps(8, 8), "reps"),
                ListRun(65.0, "kg", reps(6), "reps"),
                ListRun(60.0, "kg", reps(5), "reps"),
            ),
            rows[0].runs,
        )
    }

    @Test
    fun `a set to do says the targets, each when they differ`() {
        val equal = view(listOf(raise), set("a", 0, target = "8–10"), set("b", 0, target = "8–10"))
        assertEquals(
            listOf(RunValue.Target("8–10")),
            WatchList
                .rows(equal)[0]
                .runs
                .single()
                .values,
        )
        val different = view(listOf(raise), set("a", 0, target = "10"), set("b", 0, target = "8"))
        assertEquals(
            listOf(RunValue.Target("10"), RunValue.Target("8")),
            WatchList
                .rows(different)[0]
                .runs
                .single()
                .values,
        )
    }

    @Test
    fun `without a load the reps and their label, whatever the load of an unweighted one`() {
        val rows = WatchList.rows(view(listOf(pullUp), set("a", 0, load = 5.0, reps = 8), set("b", 0, reps = 6)))
        assertEquals(listOf(ListRun(null, null, reps(8, 6), "reps")), rows[0].runs)
    }

    @Test
    fun `a single rep is said in the singular, only of an English label`() {
        val one = view(listOf(raise), set("a", 0, reps = 1, done = true))
        assertEquals(listOf(ListRun(22.0, "kg", reps(1), "rep")), WatchList.rows(one)[0].runs)
        val target = view(listOf(pullUp.copy(repsLabel = "reps each side")), set("a", 0, target = "1"))
        assertEquals(
            "rep each side",
            WatchList
                .rows(target)[0]
                .runs
                .single()
                .repsLabel,
        )
        val italian = view(listOf(raise.copy(repsLabel = "rip.")), set("a", 0, reps = 1))
        assertEquals(
            "rip.",
            WatchList
                .rows(italian)[0]
                .runs
                .single()
                .repsLabel,
        )
        val two = view(listOf(raise), set("a", 0, reps = 1, done = true), set("b", 0, reps = 1, done = true))
        assertEquals(
            "reps",
            WatchList
                .rows(two)[0]
                .runs
                .single()
                .repsLabel,
        )
    }

    @Test
    fun `unknown values are left out`() {
        val some = view(listOf(raise), set("a", 0, reps = null, done = true), set("b", 0, done = true))
        assertEquals(listOf(ListRun(22.0, "kg", reps(10), "reps")), WatchList.rows(some)[0].runs)
        val load = view(listOf(raise), set("a", 0, reps = null), set("b", 0, reps = null))
        assertEquals(listOf(ListRun(22.0, "kg", emptyList(), null)), WatchList.rows(load)[0].runs)
        val nothing = view(listOf(raise), set("a", 0, load = null, reps = null))
        assertEquals(emptyList<ListRun>(), WatchList.rows(nothing)[0].runs)
    }

    @Test
    fun `a set done on each side is one set, done when both sides are`() {
        val rows =
            WatchList.rows(
                view(
                    listOf(raise),
                    set("x:right", 0, load = 10.0, done = true),
                    set("x:left", 0, load = 12.0, done = true),
                    set("y:right", 0, done = true),
                    set("y:left", 0),
                ),
            )
        assertEquals(RowState.BEGUN, rows[0].state)
        assertEquals(1, rows[0].setsDone)
        assertEquals(2, rows[0].setsTotal)
        assertEquals(listOf(ListRun(10.0, "kg", reps(10), "reps")), rows[0].runs)
    }

    @Test
    fun `a time or a distance says the goal to do, and no values once begun`() {
        val plank = SnapshotExercise("Plank", true, "kg", "s", null, timed = true)
        val run =
            SnapshotExercise(
                "Run",
                false,
                "",
                "",
                null,
                noReps = true,
                cardio = true,
                distanceLabel = "km",
                distanceUnitM = 1_000.0,
            )
        val toDo =
            WatchList.rows(
                view(
                    listOf(plank, run, run),
                    set("a", 0, load = 10.0, reps = null, goalS = 60),
                    set("b", 0, load = 10.0, reps = null, goalS = 60),
                    set("c", 1, load = null, reps = null).copy(goalM = 3_000.0),
                    set("d", 2, load = null, reps = null, goalS = 1_800).copy(goalM = 3_000.0),
                ),
            )
        assertEquals(listOf(ListRun(10.0, "kg", listOf(RunValue.Seconds(60)), null)), toDo[0].runs)
        assertEquals(listOf(RunValue.Distance(3_000.0, "km", 1_000.0)), toDo[1].runs.single().values)
        assertEquals(listOf(RunValue.Seconds(1_800)), toDo[2].runs.single().values)
        val begun =
            WatchList.rows(
                view(listOf(plank), set("a", 0, goalS = 60, done = true), set("b", 0, goalS = 60)),
            )
        assertEquals(RowState.BEGUN, begun[0].state)
        assertEquals(emptyList<ListRun>(), begun[0].runs)
    }

    @Test
    fun `an exercise without a count says no values once done`() {
        val carry = raise.copy(noReps = true)
        assertEquals(emptyList<ListRun>(), WatchList.rows(view(listOf(carry), set("a", 0, done = true)))[0].runs)
        assertEquals(
            listOf(ListRun(22.0, "kg", emptyList(), null)),
            WatchList.rows(view(listOf(carry), set("a", 0)))[0].runs,
        )
    }

    @Test
    fun `all done leaves no row current, and an exercise without sets has no row`() {
        val rows = WatchList.rows(view(listOf(raise, raise), set("a", 0, done = true)))
        assertEquals(1, rows.size)
        assertEquals(false, rows[0].current)
        assertEquals(RowState.DONE, rows[0].state)
    }

    @Test
    fun `a row carries the icon of its exercise, if any`() {
        val rows = WatchList.rows(view(listOf(bench.copy(icon = "bench-press"), raise), set("a", 0), set("b", 1)))
        assertEquals(listOf("bench-press", null), rows.map { it.icon })
    }

    @Test
    fun `the queue is applied on top`() {
        val snapshot =
            WatchSnapshot(emptyMap(), workout(listOf(raise, pullUp), listOf(set("a", 0), set("b", 0), set("c", 1))))
        val view = WatchWorkout.view(snapshot, EventQueue().done("w", "a", 24.0, 9, 0), ME)!!
        val row = WatchList.rows(view)[0]
        assertEquals(RowState.BEGUN, row.state)
        assertEquals(listOf(ListRun(24.0, "kg", reps(9), "reps")), row.runs)
        assertEquals(NextExercise("A2", "Pull-up"), WatchList.next(view))
    }

    private companion object {
        const val ME = "4f1c2a9be07d"
    }
}
