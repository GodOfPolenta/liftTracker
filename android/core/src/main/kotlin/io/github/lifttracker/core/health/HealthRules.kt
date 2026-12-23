// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.health

/**
 * The backend rejects a whole request for one invalid record (docs/api.md), so what a health store holds is
 * cleaned before it is sent: otherwise one odd reading would block every later sync.
 */
object HealthRules {
    private const val SOURCE_MAX = 200
    private const val BPM_MIN = 20L
    private const val BPM_MAX = 260L
    private val ID = Regex("^[A-Za-z0-9._:-]{1,128}$")
    private val EXERCISE_TYPE = Regex("^[a-z0-9_]{1,64}$")

    /** The record in an acceptable form, or null when it cannot be sent. */
    fun sanitize(record: HealthRecord): HealthRecord? {
        val data = sanitizeData(record.data)
        val endsBeforeStart = record.endAt?.toInstant()?.isBefore(record.startAt.toInstant()) == true
        if (data == null || !ID.matches(record.id) || endsBeforeStart) return null
        return record.copy(source = record.source?.take(SOURCE_MAX)?.ifEmpty { null }, data = data)
    }

    private fun sanitizeData(data: HealthData): HealthData? =
        when (data) {
            is HealthData.Value -> data.takeIf { isAmount(it.value.toDouble()) }
            is HealthData.HeartRate ->
                data.samples
                    .filter { it.bpm in BPM_MIN..BPM_MAX }
                    .takeIf { it.isNotEmpty() }
                    ?.let { HealthData.HeartRate(it) }
            is HealthData.Sleep -> data
            is HealthData.Exercise ->
                data.takeIf { EXERCISE_TYPE.matches(it.exerciseType) }?.let {
                    it.copy(
                        distanceM = it.distanceM?.takeIf(::isAmount),
                        activeKcal = it.activeKcal?.takeIf(::isAmount),
                        totalKcal = it.totalKcal?.takeIf(::isAmount),
                        elevationGainM = it.elevationGainM?.takeIf(::isAmount),
                        maxSpeedMps = it.maxSpeedMps?.takeIf(::isAmount),
                        steps = it.steps?.takeIf { n -> n >= 0 },
                    )
                }
        }

    private fun isAmount(value: Double): Boolean = value.isFinite() && value >= 0
}
