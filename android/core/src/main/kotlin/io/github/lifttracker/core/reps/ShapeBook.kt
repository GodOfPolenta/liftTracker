// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.reps

import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** The movements learned so far, per exercise: the last [MAX_SHAPES] of each. Not thread-safe. */
class ShapeBook {
    // The exercise learned last comes last.
    private val shapes = LinkedHashMap<String, List<RepShape>>()

    fun of(exercise: String): List<RepShape> = shapes[exercise].orEmpty()

    fun add(
        exercise: String,
        shape: RepShape,
    ) {
        val next = (listOf(shape) + shapes.remove(exercise).orEmpty()).take(MAX_SHAPES)
        shapes[exercise] = next
        if (shapes.size > MAX_EXERCISES) shapes.remove(shapes.keys.first())
    }

    /** Per exercise a list of shapes: the samples of a rep, then its points. */
    fun toJson(): String =
        Json.encodeToString(shapes.mapValues { (_, list) -> list.map { listOf(it.samples) + it.points.toList() } })

    companion object {
        const val MAX_SHAPES = 3
        private const val MAX_EXERCISES = 100

        /** Anything unreadable is left out: it is learned again. */
        fun parse(json: String?): ShapeBook {
            val book = ShapeBook()
            val read =
                try {
                    json?.let { Json.decodeFromString<Map<String, List<List<Double>>>>(it) }.orEmpty()
                } catch (_: SerializationException) {
                    emptyMap()
                }
            for ((exercise, lists) in read) {
                val shapes =
                    lists
                        .filter { it.size == RepShape.VALUES + 1 && it[0] > 0 }
                        .map { RepShape(it.drop(1).toDoubleArray(), it[0]) }
                if (shapes.isNotEmpty()) book.shapes[exercise] = shapes.take(MAX_SHAPES)
            }
            return book
        }
    }
}
