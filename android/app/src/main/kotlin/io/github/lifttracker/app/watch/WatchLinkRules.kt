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

/** How long after the app came to the front a link without a workout is looked for. */
const val FRONT_SEARCH_MS = 60_000L

/** What decides whether there is a Bluetooth link to the watch. */
data class LinkNeeds(
    val enabled: Boolean,
    /** [WatchLinkService] runs or has been asked to start: a workout, and the time just after it. */
    val service: Boolean,
    /** Time since the app came to the front; null while it is not on the screen. */
    val sinceFrontMs: Long?,
    /** Whether the latest snapshot has a workout; null without a snapshot. */
    val workout: Boolean?,
    val blocked: Boolean,
    val connected: Boolean,
    /** The watch has been found and the connection is being made. */
    val connecting: Boolean,
)

/**
 * The service wants the link whatever else; without it, only the app on the screen with no workout does, and
 * it searches for [FRONT_SEARCH_MS] only.
 */
fun linkWanted(needs: LinkNeeds): Boolean = needs.enabled && (needs.service || screenWants(needs))

private fun screenWants(needs: LinkNeeds): Boolean {
    val since = needs.sinceFrontMs
    if (since == null || needs.workout != false || needs.blocked) return false
    return needs.connected || needs.connecting || since < FRONT_SEARCH_MS
}

/** A message to write to the watch. */
data class WatchWrite(
    val version: Long,
    val json: String,
    val routines: Boolean,
)

/**
 * What to write next on a connection that has written the versions [sentSnapshot] and [sentRoutines]; null
 * when there is nothing. The snapshot comes first, and routines only while it has no workout.
 */
fun nextWrite(
    snapshot: Published?,
    routines: Routines?,
    sentSnapshot: Long,
    sentRoutines: Long,
): WatchWrite? =
    when {
        snapshot == null -> null
        snapshot.version != sentSnapshot -> WatchWrite(snapshot.version, snapshot.json, routines = false)
        snapshot.running || routines == null || routines.version == sentRoutines -> null
        else -> WatchWrite(routines.version, routines.json, routines = true)
    }
