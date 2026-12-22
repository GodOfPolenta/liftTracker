// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.health

import androidx.health.connect.client.records.ExerciseSessionRecord
import org.junit.Assert.assertEquals
import org.junit.Test
import java.lang.reflect.Modifier

class HealthNamesTest {
    /** Every constant of the library, so that a new version with more types cannot go unnoticed. */
    @Test
    fun `exercise names are the Health Connect constant names in lower case`() {
        val prefix = "EXERCISE_TYPE_"
        val constants =
            ExerciseSessionRecord::class.java.fields.filter {
                it.name.startsWith(prefix) && it.type == Int::class.javaPrimitiveType && Modifier.isStatic(it.modifiers)
            }
        assertEquals(
            constants.associate { it.getInt(null) to it.name.removePrefix(prefix).lowercase() }.toSortedMap(),
            constants.associate { it.getInt(null) to exerciseTypeName(it.getInt(null)) }.toSortedMap(),
        )
        assertEquals("snowboarding", exerciseTypeName(ExerciseSessionRecord.EXERCISE_TYPE_SNOWBOARDING))
        assertEquals("other_workout", exerciseTypeName(-1))
    }
}
