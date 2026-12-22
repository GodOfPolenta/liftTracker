// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.watch

import io.github.lifttracker.core.watch.WatchProtocol

private const val FIRST_PAUSE_MS = 2_000L
private const val LONGEST_PAUSE_MS = 30_000L

/** The pause between attempts to reach the watch, doubling from 2 s up to 30 s. */
class Backoff {
    private var pause = FIRST_PAUSE_MS

    fun next(): Long = pause.also { pause = (pause * 2).coerceAtMost(LONGEST_PAUSE_MS) }

    fun reset() {
        pause = FIRST_PAUSE_MS
    }
}

/** The watch id in the advertisement's service data, or null when it is not one. */
fun watchId(serviceData: ByteArray?): String? =
    serviceData?.takeIf { it.size == WatchProtocol.WATCH_ID_BYTES }?.toHexString()

/** The first watch found is taken; once one is remembered, only that one. */
fun isWanted(
    remembered: String?,
    found: String?,
): Boolean = found != null && (remembered == null || remembered == found)
