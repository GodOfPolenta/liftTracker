// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import io.github.lifttracker.app.sync.PHONE_PAGE_URL
import java.net.URLDecoder

/** The folder of the assets with the page inside the app. */
const val PAGE_FOLDER = "web"

private const val INDEX = "index.html"

private val MIME_TYPES =
    mapOf(
        "css" to "text/css",
        "html" to "text/html",
        "js" to "text/javascript",
        "json" to "application/json",
        "md" to "text/markdown",
        "png" to "image/png",
        "svg" to "image/svg+xml",
        "txt" to "text/plain",
        "webmanifest" to "application/manifest+json",
        "webp" to "image/webp",
        "woff2" to "font/woff2",
    )

/** What the app does with a request of the web view while it shows the phone's page (docs/app-host.md). */
sealed interface PageRequest {
    /** Another origin: it goes to the network. */
    data object Elsewhere : PageRequest

    /** The page's origin, but nothing the app has: 404. */
    data object Missing : PageRequest

    data class File(
        /** Path in the assets. */
        val asset: String,
        val mimeType: String,
        /** Only the headers are wanted. */
        val headOnly: Boolean,
    ) : PageRequest
}

fun pageRequest(
    method: String,
    url: String,
): PageRequest {
    if (!WebOrigin.same(PHONE_PAGE_URL, url)) return PageRequest.Elsewhere
    if (method != "GET" && method != "HEAD") return PageRequest.Missing
    val path = assetPath(url) ?: return PageRequest.Missing
    val mimeType = MIME_TYPES[path.substringAfterLast('.', "").lowercase()] ?: "application/octet-stream"
    return PageRequest.File("$PAGE_FOLDER/$path", mimeType, headOnly = method == "HEAD")
}

/** The file asked for, relative to the page's folder; null for a path that is not a plain one. */
private fun assetPath(url: String): String? {
    val raw =
        url
            .trim()
            .substringAfter("://")
            .substringBefore('#')
            .substringBefore('?')
            .substringAfter('/', "")
    if (raw.isEmpty()) return INDEX
    // "+" means itself in a path.
    val path = runCatching { URLDecoder.decode(raw.replace("+", "%2B"), "UTF-8") }.getOrNull() ?: return null
    val plain =
        path.split('/').all { it.isNotEmpty() && it != "." && it != ".." } &&
            path.none { it == '\\' || it.isISOControl() }
    return path.takeIf { plain }
}
