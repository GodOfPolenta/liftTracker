// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.watch

import io.github.lifttracker.core.watch.WatchProtocol
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

// What the phone does with the messages it carries: it does not interpret them beyond this.

/** Whether the page's snapshot is small enough to be taken. */
fun fitsWatch(snapshot: String): Boolean =
    snapshot.length <= WatchProtocol.MAX_MESSAGE_BYTES &&
        snapshot.encodeToByteArray().size <= WatchProtocol.MAX_MESSAGE_BYTES

/** Whether a workout is in progress in [snapshot]; null when it is not a snapshot at all. */
fun workoutRunning(snapshot: String): Boolean? {
    val root = runCatching { Json.parseToJsonElement(snapshot) }.getOrNull() as? JsonObject ?: return null
    val workout = root["workout"] ?: return null
    return workout !is JsonNull
}

/** The id of the workout in progress in [snapshot], or null without one. */
fun workoutId(snapshot: String): String? {
    val root = runCatching { Json.parseToJsonElement(snapshot) }.getOrNull() as? JsonObject
    val id = (root?.get("workout") as? JsonObject)?.get("id") as? JsonPrimitive
    return id?.contentOrNull
}

/** The script that hands an events message to the page, with the message escaped as a string literal. */
fun eventsScript(message: String): String {
    val literal =
        JsonPrimitive(message)
            .toString()
            // Legal in JSON, but line ends in older JavaScript.
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")
    return "window.LiftTrackerWatch && window.LiftTrackerWatch.receive($literal)"
}
