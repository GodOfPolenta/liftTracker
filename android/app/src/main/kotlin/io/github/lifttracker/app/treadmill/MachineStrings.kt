// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.treadmill

import io.github.lifttracker.app.R
import io.github.lifttracker.core.ftms.MachineKind

/** The name of a machine of [kind] as shown; null when the kind is not known yet. */
fun machineName(kind: MachineKind?): Int =
    when (kind) {
        null -> R.string.machine_any
        MachineKind.TREADMILL -> R.string.treadmill_record_title
        MachineKind.BIKE -> R.string.machine_bike
        MachineKind.ELLIPTICAL -> R.string.machine_elliptical
        MachineKind.ROWER -> R.string.machine_rower
        MachineKind.CLIMBER -> R.string.machine_climber
    }
