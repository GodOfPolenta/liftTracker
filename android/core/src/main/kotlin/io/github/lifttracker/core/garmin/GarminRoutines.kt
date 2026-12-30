// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

import io.github.lifttracker.core.watch.PreparedRoutine
import io.github.lifttracker.core.watch.WatchRoutines
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonArray
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** The routines as a Garmin watch gets them (`docs/garmin.md`, "Routines"). */
class GarminRoutines private constructor(
    /** `made_ms` of the list, as text. */
    val made: String,
    /** `r` of an answer. */
    val list: JsonObject,
    /** Per number, the routine that `g` of an answer carries. */
    val routines: Map<Long, JsonObject>,
) {
    companion object {
        /** What a watch can keep: one routine, and all of them, in bytes of UTF-8. */
        private const val ROUTINE_BYTES = 12_000
        private const val ROUTINES_BYTES = 48_000
        private const val MAX_ID = 100
        private const val MAX_MADE_MS = 100_000_000_000_000L

        /** From the message `lifttracker.watch-routines/1`; null when it cannot be used. */
        fun parse(message: String): GarminRoutines? {
            val parsed = WatchRoutines.parse(message)
            return if (parsed == null || parsed.madeMs !in 1..MAX_MADE_MS) null else compact(parsed)
        }

        private fun compact(message: WatchRoutines): GarminRoutines? {
            val rows = ArrayList<JsonArray>()
            val texts = LinkedHashMap<Long, JsonObject>()
            // Index in the message to index in the list: a routine left out moves those after it.
            val places = HashMap<Int, Int>()
            var total = 0
            message.routines.forEachIndexed { index, routine ->
                val plan = GarminAnswer.plan(routine.workout, shortIds(routine))
                val size = plan.toString().encodeToByteArray().size
                if (size > ROUTINE_BYTES || total + size > ROUTINES_BYTES) return@forEachIndexed
                val id = routine.workout.id
                if (id.isEmpty() || id.codePointCount(0, id.length) > MAX_ID) return null
                total += size
                val number = GarminAnswer.version(plan)
                texts[number] = plan
                places[index] = rows.size
                rows +=
                    buildJsonArray {
                        add(id)
                        add(number)
                        add(plan.getValue("n"))
                        add(GarminAnswer.plain(routine.about))
                    }
            }
            val made = message.madeMs.toString()
            val list =
                buildJsonObject {
                    put("m", made)
                    put("i", JsonArray(rows))
                    put("d", days(message, places))
                }
            return GarminRoutines(made, list, texts)
        }

        /** The same routine has other ids in every list. Entries of one set differ only after the colon. */
        private fun shortIds(routine: PreparedRoutine): List<String> {
            val whole = HashMap<String, Int>()
            return routine.workout.sets.map { set ->
                val name = set.id.substringBefore(':')
                "${whole.getOrPut(name) { whole.size }}${set.id.substring(name.length)}"
            }
        }

        private fun days(
            message: WatchRoutines,
            places: Map<Int, Int>,
        ): JsonArray =
            buildJsonArray {
                message.days.keys.sorted().forEach { date ->
                    addJsonArray {
                        add(date)
                        addJsonArray {
                            message.days.getValue(date).forEach { day ->
                                val place = places[day.index] ?: return@forEach
                                addJsonArray {
                                    add(place)
                                    add(GarminAnswer.plain(day.line.orEmpty()))
                                }
                            }
                        }
                    }
                }
            }
    }
}
