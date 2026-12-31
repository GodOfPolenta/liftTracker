// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import java.net.URI
import java.net.URISyntaxException

/*
 * What moving between the phone and a server reads and writes (docs/app-host.md).
 */

private const val NAME_MAX = 60

/** How much the copy of the phone's page holds (the backup file of docs/local-mode.md). */
data class CopyCounts(
    val workouts: Int,
    val routines: Int,
    /** Gyms, own exercises and body weights. */
    val others: Int,
) {
    val hasData: Boolean get() = workouts + routines + others > 0
}

private fun jsonObject(text: String): JsonObject? =
    try {
        Json.parseToJsonElement(text) as? JsonObject
    } catch (_: SerializationException) {
        null
    }

fun isJsonObject(text: String): Boolean = jsonObject(text) != null

/** Null when there is no copy or it cannot be read. */
fun copyCounts(text: String): CopyCounts? {
    val root = jsonObject(text) ?: return null

    fun count(key: String) = (root[key] as? JsonArray)?.size ?: 0
    return CopyCounts(
        workouts = count("workouts"),
        routines = count("routines"),
        others = count("gyms") + count("exercises") + count("measurements"),
    )
}

/** What `handRead` answers. [backup] is a JSON object already and goes in as it is. */
fun handText(
    backup: String,
    replace: Boolean,
): String = """{"replace":$replace,"backup":$backup}"""

/** A name that comes from a web page, made fit for a dialog. */
fun shownName(name: String): String =
    name
        .filterNot { it.isISOControl() || it.category == CharCategory.FORMAT }
        .trim()
        .take(NAME_MAX)

/** The host of the server's address; the whole address when it cannot be told. */
fun serverHost(url: String): String =
    try {
        URI(url).host ?: url
    } catch (_: URISyntaxException) {
        url
    }

fun answeredScript(yes: Boolean): String = phoneScript("answered", if (yes) "yes" else "no")

/** [result] is "closed" or "failed". */
fun leftScript(result: String): String = phoneScript("left", result)

const val LEAVING_SCRIPT = "window.LiftTrackerPhone && window.LiftTrackerPhone.leaving()"

private fun phoneScript(
    call: String,
    value: String,
) = "window.LiftTrackerPhone && window.LiftTrackerPhone.$call('$value')"
