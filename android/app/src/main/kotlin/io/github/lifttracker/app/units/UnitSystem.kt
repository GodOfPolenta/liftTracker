// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.units

private const val M_PER_KM = 1000.0
private const val M_PER_MILE = 1609.344
private const val M_PER_FOOT = 0.3048
private const val SECONDS_PER_HOUR = 3600.0

/** The units the person reads (docs/app-host.md, `units`); storage and what is sent stay in SI. */
enum class UnitSystem(
    private val metresPerUnit: Double,
) {
    METRIC(M_PER_KM),
    IMPERIAL(M_PER_MILE),
    ;

    /** Kilometres or miles. */
    fun distance(metres: Double): Double = metres / metresPerUnit

    /** Kilometres or miles per hour. */
    fun speed(metresPerSecond: Double): Double = metresPerSecond * (SECONDS_PER_HOUR / metresPerUnit)

    /** Metres or feet, for a climb. */
    fun climb(metres: Double): Double = if (this == IMPERIAL) metres / M_PER_FOOT else metres

    companion object {
        /** `imperial`; any other text means metric. */
        fun of(text: String?): UnitSystem = if (text == "imperial") IMPERIAL else METRIC
    }
}
