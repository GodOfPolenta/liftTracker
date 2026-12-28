// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import kotlinx.serialization.json.JsonPrimitive

private const val MAX_HEARD_CHARS = 4000
private val LANGUAGE_TAG = Regex("[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,4}")

/** How a `listen` of the page ended (docs/app-host.md). */
enum class HeardResult(
    val code: String,
) {
    HEARD("heard"),

    /** The person said nothing or went back. */
    CLOSED("closed"),

    /** The phone has nothing that understands speech. */
    MISSING("missing"),
}

/** The words are not to be trusted: they reach the page only inside a string literal. */
fun heardScript(
    result: HeardResult,
    text: String = "",
): String {
    val literal =
        JsonPrimitive(capped(text))
            .toString()
            // Legal in JSON, but line ends in older JavaScript.
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")
            // Would end a script element, should the string ever be put in one.
            .replace("</", "<\\/")
    return "window.LiftTrackerVoice && window.LiftTrackerVoice.heard('${result.code}', $literal)"
}

/** Never half of a character made of two. */
private fun capped(text: String): String {
    if (text.length <= MAX_HEARD_CHARS) return text
    val cut = text.take(MAX_HEARD_CHARS)
    return if (cut.last().isHighSurrogate()) cut.dropLast(1) else cut
}

/** [language] when it looks like a BCP 47 tag such as `it-IT`; otherwise null, and the phone's own is used. */
fun languageTag(language: String?): String? = language?.takeIf(LANGUAGE_TAG::matches)
