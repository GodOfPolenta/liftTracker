// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

private const val DEFAULT_NAME = "lifttracker.json"
private const val MAX_NAME = 100
private const val MAX_EXTENSION = 10
private const val FORBIDDEN = "/\\:*?\"<>|"

/** The name proposed to the system for a file of the page: no path, no hidden file, not endless. */
fun safeFileName(name: String?): String {
    val clean =
        name
            .orEmpty()
            .map { if (it in FORBIDDEN || it.isISOControl()) '_' else it }
            .joinToString("")
            .trim()
            .trimStart('.')
            .trim()
    if (clean.isEmpty()) return DEFAULT_NAME
    if (clean.length <= MAX_NAME) return clean
    val extension = clean.substringAfterLast('.', "")
    val suffix = if (extension.length in 1..MAX_EXTENSION) ".$extension" else ""
    var stem = clean.take(MAX_NAME - suffix.length)
    // Half of a two-part character is no character.
    if (stem.last().isHighSurrogate()) stem = stem.dropLast(1)
    return stem + suffix
}
