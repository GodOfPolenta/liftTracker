// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

/** Constants of `docs/garmin.md`. */
object GarminProtocol {
    const val ADDRESS = "127.0.0.1"
    const val PORT = 28_761
    const val HOST = "$ADDRESS:$PORT"
    const val PATH = "/garmin/1"
    const val KEY_HEADER = "X-LiftTracker-Key"

    const val MAX_HEAD_BYTES = 8 * 1024
    const val MAX_BODY_BYTES = 64 * 1024

    /** For the whole request, not per read. */
    const val REQUEST_TIMEOUT_MS = 5_000L

    const val MAX_EVENTS = 20
    const val MAX_HEART_SAMPLES = 60

    /** An allowed request this recent means the watch is connected. */
    const val CONNECTED_MS = 30_000L

    /** How long a key answered with "Back" is not asked about. */
    const val REFUSED_MS = 60_000L
}
