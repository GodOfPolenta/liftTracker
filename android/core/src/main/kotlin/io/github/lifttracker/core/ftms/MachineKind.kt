// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.ftms

/** The kinds of cardio machine (docs/cardio-machines.md). */
enum class MachineKind {
    TREADMILL,
    BIKE,
    ELLIPTICAL,
    ROWER,
    CLIMBER,
    ;

    /** The name in documents and calls. */
    val wire: String get() = name.lowercase()

    companion object {
        fun of(wire: String): MachineKind? = entries.firstOrNull { it.wire == wire }
    }
}
