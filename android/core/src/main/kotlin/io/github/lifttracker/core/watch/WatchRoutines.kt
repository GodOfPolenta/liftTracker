// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.longOrNull

/** A routine as the workout it would be if it started now; [json] is that workout as received, to be copied. */
data class PreparedRoutine(
    val workout: SnapshotWorkout,
    /** A line on its length, ready to show. */
    val about: String,
    val json: JsonObject,
)

/** A routine as proposed on one day, with the line on why. */
data class RoutineChoice(
    val routine: PreparedRoutine,
    val line: String?,
)

/** One entry of `days`: index into `routines` and the line on why. */
data class RoutineDay(
    val index: Int,
    val line: String?,
)

/** The routines of `docs/watch-protocol.md`, "Routines on the watch". */
data class WatchRoutines(
    val madeMs: Long,
    val routines: List<PreparedRoutine>,
    /** Local date (yyyy-MM-dd) to the order of that day. */
    val days: Map<String, List<RoutineDay>>,
) {
    fun find(id: String): PreparedRoutine? = routines.find { it.workout.id == id }

    /**
     * The routines in the order to propose on [date] (yyyy-MM-dd). Before the first day of the list its order
     * holds; after the last the order of the last, without the lines. Routines the day does not name come after,
     * without a line; those in [begun] (ids of prepared workouts) go to the end, without a line.
     */
    fun forDay(
        date: String,
        begun: Set<String>,
    ): List<RoutineChoice> {
        val dates = days.keys.sorted()
        val exact = days[date]
        val order =
            when {
                exact != null -> exact
                dates.isEmpty() -> emptyList()
                date < dates.first() -> days.getValue(dates.first())
                else -> days.getValue(dates.last { it < date }).map { it.copy(line = null) }
            }
        val named =
            order
                .filter { it.index in routines.indices }
                .distinctBy { it.index }
                .map { RoutineChoice(routines[it.index], it.line) }
        val rest =
            routines.indices
                .filter { index -> order.none { it.index == index } }
                .map { RoutineChoice(routines[it], null) }
        val (again, fresh) = (named + rest).partition { it.routine.workout.id in begun }
        return fresh + again.map { it.copy(line = null) }
    }

    companion object {
        /** Null when [json] is malformed or has another schema. */
        fun parse(json: String): WatchRoutines? =
            try {
                read(Json.parseToJsonElement(json).obj())
            } catch (_: IllegalArgumentException) {
                null
            }
    }
}

/**
 * Of [begun] (id of a prepared workout to when it was started) those started after the list made at [madeMs]:
 * the older ones the list already knows about.
 */
fun begunSince(
    begun: Map<String, Long>,
    madeMs: Long,
): Map<String, Long> = begun.filterValues { it > madeMs }

private fun read(root: JsonObject): WatchRoutines {
    val schema = root.text("schema")
    require(schema != null && majorOf(schema) == majorOf(WatchProtocol.ROUTINES_SCHEMA)) { "schema" }
    return WatchRoutines(
        madeMs = requireNotNull((root.value("made_ms") as? JsonPrimitive)?.longOrNull) { "made_ms" },
        routines =
            root.array("routines").map {
                val o = it.obj()
                val json = requireNotNull(o.value("workout")) { "workout" }.obj()
                PreparedRoutine(workout(json), o.text("about").orEmpty(), json)
            },
        days =
            root
                .value("days")
                ?.obj()
                ?.mapValues { (_, order) -> order.array().map(::day) }
                .orEmpty(),
    )
}

private fun day(element: JsonElement): RoutineDay {
    val row = element.array()
    val index = requireNotNull((row.getOrNull(0) as? JsonPrimitive)?.intOrNull) { "days" }
    val line = (row.getOrNull(1) as? JsonPrimitive)?.takeIf { it.isString }?.content
    return RoutineDay(index, line)
}
