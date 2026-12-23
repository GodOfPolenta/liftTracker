// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.reps

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class ShapeBookTest {
    private val points = DoubleArray(RepShape.VALUES) { it / 10.0 }

    @Test
    fun `learned movements are stored, the last three of each exercise`() {
        val book = ShapeBook()
        for (i in 1..4) book.add("Bench", RepShape(points, i.toDouble()))
        book.add("Squat", RepShape(points, 50.0))
        val read = ShapeBook.parse(book.toJson())
        assertEquals(listOf(4.0, 3.0, 2.0), read.of("Bench").map { it.samples })
        assertEquals(
            points.toList(),
            read
                .of("Squat")
                .single()
                .points
                .toList(),
        )
        assertEquals(0, read.of("Row").size)
        for (bad in listOf(null, "", "{", "[]", """{"Bench":[[1,2]]}""")) {
            assertEquals(0, ShapeBook.parse(bad).of("Bench").size)
        }
    }
}
