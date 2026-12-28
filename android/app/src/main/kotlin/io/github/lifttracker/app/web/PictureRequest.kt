// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

/** True when the page's file input takes pictures and nothing else; no type at all means any file. */
fun asksForPictures(acceptTypes: Array<String>): Boolean {
    val types = acceptTypes.map { it.trim() }.filter { it.isNotEmpty() }
    return types.isNotEmpty() && types.all { it.startsWith("image/", ignoreCase = true) }
}
