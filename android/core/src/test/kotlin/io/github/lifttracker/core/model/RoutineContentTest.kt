// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.model

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class RoutineContentTest {
    @Test
    fun `round trips the contract example`() {
        val text =
            """
            {"notes": "Upper A", "exercises": [{"key": "e1", "exercise_id": "x", "superset_group": null,
             "rest_s": 150, "notes": "", "rotation_group": null, "progression_rule_id": null,
             "sets": [{"set_type": "warmup", "reps_min": 8, "reps_max": 8, "load_kg": 40, "load_mode": "total"},
                      {"set_type": "normal", "reps_min": 6, "reps_max": 8, "load_kg": 80, "load_mode": "total",
                       "rir": 2}]}]}
            """.trimIndent()
        val content = RoutineContent.fromJson(text)
        assertEquals(150, content.exercises.single().restS)
        assertEquals(
            80.0,
            content.exercises
                .single()
                .sets[1]
                .loadKg,
        )
        assertEquals(content, RoutineContent.fromJson(content.toJson()))
    }
}
