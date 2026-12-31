// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

/** The exercise of the set after the one to do, when it is another one. */
data class NextExercise(
    /** "A2" in a superset or circuit; null for an exercise on its own. */
    val place: String?,
    val name: String,
)

enum class RowState { TO_DO, BEGUN, DONE }

/** One value of a set, as it is to be said. */
sealed interface RunValue {
    data class Reps(
        val reps: Int,
    ) : RunValue

    /** Planned reps, ready to show ("8–10"). */
    data class Target(
        val text: String,
    ) : RunValue

    /** The goal of a set held or gone on for a time. */
    data class Seconds(
        val seconds: Int,
    ) : RunValue

    /** The goal of a set over a distance, with the unit it is shown in and how many metres that is. */
    data class Distance(
        val metres: Double,
        val label: String?,
        val unitM: Double?,
    ) : RunValue
}

/** Sets next to each other with the same load. */
data class ListRun(
    val load: Double?,
    /** Unit of [load]; null without one. */
    val unit: String?,
    /** Empty when nothing is known: the load is said alone. */
    val values: List<RunValue>,
    /** Said after the last of the reps; null after a time or a distance, and without reps. */
    val repsLabel: String?,
)

/** One exercise in the list of the workout. */
data class ListRow(
    /** Index in the exercises of the workout. */
    val exercise: Int,
    /** "Superset A" above the first row of a group. */
    val heading: String?,
    val place: String?,
    val name: String,
    /** File of its icon; null without one. */
    val icon: String?,
    val state: RowState,
    /** Holds the set to do. */
    val current: Boolean,
    val setsDone: Int,
    val setsTotal: Int,
    /** Of the sets done in a row done or begun, else of all of them; empty when nothing can be said. */
    val runs: List<ListRun>,
)

private fun unrecorded(exercise: SnapshotExercise) = exercise.timed || exercise.cardio || exercise.noReps

private fun load(
    exercise: SnapshotExercise,
    set: SnapshotSet,
): Double? = set.load.takeIf { exercise.weighted }

private fun target(set: SnapshotSet): RunValue? =
    set.target?.takeIf { it.isNotEmpty() }?.let(RunValue::Target) ?: set.reps?.let(RunValue::Reps)

private fun goal(
    exercise: SnapshotExercise,
    set: SnapshotSet,
): RunValue? =
    WatchCardio.goalSeconds(set)?.let(RunValue::Seconds)
        ?: WatchCardio.goalMetres(set)?.let {
            RunValue.Distance(it, exercise.distanceLabel, exercise.distanceUnitM)
        }

/** "A2" of "Superset A2". */
private fun placeOf(group: String): String = group.substringAfterLast(' ')

/** "Superset A" of "Superset A2". */
private fun headingOf(group: String): String = group.trimEnd { it.isDigit() }.trim()

/** `docs/watch-protocol.md`, "Next exercise and list of the workout". */
object WatchList {
    private const val WARMUP_TYPE = "warmup"

    /** "rep" of "reps", for a single 1; a label in another language is said as it is. */
    fun singular(repsLabel: String): String =
        if (repsLabel.startsWith("reps")) "rep" + repsLabel.removePrefix("reps") else repsLabel

    fun next(view: WatchView): NextExercise? {
        val current = view.current ?: return null
        val sets = view.workout.sets
        val after = sets.drop(current + 1).firstOrNull { !it.done } ?: return null
        if (after.ex == sets[current].ex) return null
        val exercise = view.workout.exercises[after.ex]
        return NextExercise(exercise.group?.let(::placeOf), exercise.name)
    }

    fun rows(view: WatchView): List<ListRow> {
        val sets = view.workout.sets
        val currentExercise = view.current?.let { sets[it].ex }
        var groupBefore: String? = null
        return view.workout.exercises.indices.mapNotNull { index ->
            val entries = sets.filter { it.ex == index }
            if (entries.isEmpty()) return@mapNotNull null
            val exercise = view.workout.exercises[index]
            val group = exercise.group?.let(::headingOf)
            val heading = group.takeIf { it != groupBefore }
            groupBefore = group
            row(index, exercise, wholeSets(entries), heading, index == currentExercise)
        }
    }

    /** A set held on each side is two entries, done when both are. */
    private fun wholeSets(entries: List<SnapshotSet>): List<SnapshotSet> =
        entries
            .groupBy { it.id.substringBefore(':') }
            .values
            .map { sides -> sides.first().copy(done = sides.all { it.done }) }

    private fun row(
        index: Int,
        exercise: SnapshotExercise,
        all: List<SnapshotSet>,
        heading: String?,
        current: Boolean,
    ): ListRow {
        val sets = all.filter { it.type != WARMUP_TYPE }.ifEmpty { all }
        val done = sets.filter { it.done }
        val state =
            when (done.size) {
                sets.size -> RowState.DONE
                0 -> RowState.TO_DO
                else -> RowState.BEGUN
            }
        return ListRow(
            exercise = index,
            heading = heading,
            place = exercise.group?.let(::placeOf),
            name = exercise.name,
            icon = exercise.icon,
            state = state,
            current = current,
            setsDone = done.size,
            setsTotal = sets.size,
            runs = if (state == RowState.TO_DO) planned(exercise, sets) else done(exercise, done),
        )
    }

    /** What was done of a time, a distance or without a count is not in the snapshot. */
    private fun done(
        exercise: SnapshotExercise,
        sets: List<SnapshotSet>,
    ): List<ListRun> {
        if (unrecorded(exercise)) return emptyList()
        return runs(exercise, sets.map { load(exercise, it) to it.reps?.let(RunValue::Reps) })
    }

    private fun planned(
        exercise: SnapshotExercise,
        sets: List<SnapshotSet>,
    ): List<ListRun> {
        val values =
            sets.map { set ->
                val value = if (unrecorded(exercise)) goal(exercise, set) else target(set)
                load(exercise, set) to value
            }
        // All alike: said once.
        return runs(exercise, if (values.distinct().size == 1) values.take(1) else values)
    }

    private fun runs(
        exercise: SnapshotExercise,
        sets: List<Pair<Double?, RunValue?>>,
    ): List<ListRun> {
        val grouped = mutableListOf<Pair<Double?, MutableList<RunValue>>>()
        sets.forEach { (load, value) ->
            val last = grouped.lastOrNull()?.takeIf { it.first == load }
            val values = last?.second ?: mutableListOf<RunValue>().also { grouped.add(load to it) }
            value?.let(values::add)
        }
        val unit = exercise.loadLabel.substringBefore(' ').takeIf { it.isNotEmpty() }
        return grouped
            .filter { (load, values) -> load != null || values.isNotEmpty() }
            .map { (load, values) -> ListRun(load, unit.takeIf { load != null }, values, label(exercise, values)) }
    }

    private fun label(
        exercise: SnapshotExercise,
        values: List<RunValue>,
    ): String? {
        if (values.none { it is RunValue.Reps || it is RunValue.Target }) return null
        val only = values.singleOrNull()
        val one = only == RunValue.Reps(1) || only == RunValue.Target("1")
        return exercise.repsLabel.takeIf { it.isNotEmpty() }?.let { if (one) singular(it) else it }
    }
}
