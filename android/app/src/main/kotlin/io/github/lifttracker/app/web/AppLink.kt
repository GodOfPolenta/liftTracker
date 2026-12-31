// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

/** The kinds of `lifttracker://<kind>/<data>` link that open a page (docs/app-host.md). */
private val LINK_KINDS = listOf("routine", "coach", "join")
private const val MIN_DATA_CHARS = 8
private const val MAX_DATA_CHARS = 60_000
private val DATA = Regex("[A-Za-z0-9_-]+")
private const val MAX_SHARE_BYTES = 64 * 1024

/** The page's hash path for [uri], or null for anything that is not exactly such a link. */
fun linkPath(uri: String?): String? {
    val rest = uri?.removePrefix("lifttracker://")?.takeIf { it != uri } ?: return null
    val kind = LINK_KINDS.firstOrNull { rest.startsWith("$it/") } ?: return null
    val data = rest.substring(kind.length + 1)
    if (data.length !in MIN_DATA_CHARS..MAX_DATA_CHARS || !DATA.matches(data)) return null
    return "/$kind/$data"
}

/** The last link, kept in memory until the page can show it. */
class WaitingLink {
    private var path: String? = null

    /** [path] is one of [linkPath]: it needs no escaping in a script. */
    fun keep(path: String) {
        this.path = path
    }

    /** Once, and only when [ready]: [run] gets the script that moves the page, without loading it again. */
    fun deliver(
        ready: Boolean,
        run: (script: String) -> Unit,
    ) {
        if (!ready) return
        val waiting = path ?: return
        path = null
        run("location.hash = '$waiting'")
    }
}

/** Whether `shareText` of the page takes [text]. */
fun isShareable(text: String): Boolean =
    text.isNotBlank() && text.length <= MAX_SHARE_BYTES && text.encodeToByteArray().size <= MAX_SHARE_BYTES
