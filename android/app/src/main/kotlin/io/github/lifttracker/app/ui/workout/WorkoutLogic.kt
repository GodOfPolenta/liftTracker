// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.workout

import io.github.lifttracker.app.db.ExerciseEntity
import io.github.lifttracker.app.db.WorkoutSetEntity
import java.util.Locale

const val MAX_SUGGESTIONS = 6
const val LOAD_STEP_KG = 2.5

/** Exercise name in the given language (Italian falls back to English when empty). */
fun ExerciseEntity.displayName(italian: Boolean): String = if (italian && nameIt.isNotBlank()) nameIt else nameEn

/** Case-insensitive "contains" match on the English and Italian names. */
fun suggestExercises(
    query: String,
    exercises: List<ExerciseEntity>,
    limit: Int = MAX_SUGGESTIONS,
): List<ExerciseEntity> {
    val q = query.trim().lowercase(Locale.ROOT)
    if (q.isEmpty()) return emptyList()
    return exercises
        .filter { it.nameEn.lowercase(Locale.ROOT).contains(q) || it.nameIt.lowercase(Locale.ROOT).contains(q) }
        .take(limit)
}

/** True when the typed text names an existing exercise exactly (so "add" is not needed). */
fun hasExactMatch(
    query: String,
    exercises: List<ExerciseEntity>,
): Boolean {
    val q = query.trim()
    return exercises.any { it.nameEn.equals(q, ignoreCase = true) || it.nameIt.equals(q, ignoreCase = true) }
}

/** Reps and load to prefill for [set]: its own values, else those of the previous set of the same exercise. */
fun prefillFor(
    set: WorkoutSetEntity,
    exerciseSets: List<WorkoutSetEntity>,
): Pair<Int?, Double?> {
    if (set.reps != null || set.loadKg != null) return set.reps to set.loadKg
    val previous =
        exerciseSets
            .filter { it.position < set.position && (it.reps != null || it.loadKg != null) }
            .maxByOrNull { it.position }
    return previous?.reps to previous?.loadKg
}

/** "62.5" / "60": no trailing zero, always a dot. */
fun formatKg(kg: Double): String = if (kg % 1.0 == 0.0) kg.toLong().toString() else "%.1f".format(Locale.ROOT, kg)

/** Parses a decimal typed with a dot or a comma; blank or invalid gives null. */
fun parseKg(text: String): Double? =
    text
        .trim()
        .replace(',', '.')
        .toDoubleOrNull()
        ?.takeIf { it >= 0.0 }

fun parseReps(text: String): Int? = text.trim().toIntOrNull()?.takeIf { it >= 0 }
