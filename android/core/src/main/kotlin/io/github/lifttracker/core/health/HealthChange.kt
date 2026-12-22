// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.health

/** One change reported by the health store. */
sealed interface HealthChange {
    data class Upsert(
        val record: HealthRecord,
    ) : HealthChange

    data class Delete(
        val id: String,
    ) : HealthChange
}

/** What to send: records to store and ids to remove, with no id in both. */
data class HealthDelta(
    val records: List<HealthRecord> = emptyList(),
    val deletedIds: List<String> = emptyList(),
) {
    companion object {
        /** Folds changes given in order: the last change of an id wins. */
        fun of(changes: List<HealthChange>): HealthDelta {
            val last = LinkedHashMap<String, HealthChange>()
            changes.forEach { change ->
                val id =
                    when (change) {
                        is HealthChange.Upsert -> change.record.id
                        is HealthChange.Delete -> change.id
                    }
                last.remove(id)
                last[id] = change
            }
            return HealthDelta(
                records = last.values.filterIsInstance<HealthChange.Upsert>().map { it.record },
                deletedIds = last.values.filterIsInstance<HealthChange.Delete>().map { it.id },
            )
        }
    }
}
