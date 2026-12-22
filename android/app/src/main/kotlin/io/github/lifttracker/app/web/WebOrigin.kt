// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

/** Scheme, host and port of an http(s) address: what decides which pages belong to the server. */
data class WebOrigin(
    val scheme: String,
    val host: String,
    val port: Int,
) {
    companion object {
        private const val HTTP_PORT = 80
        private const val HTTPS_PORT = 443
        private const val MAX_PORT = 65_535

        // Only the start of the address is read: paths and queries may hold anything.
        private val START = Regex("""^(https?)://([^/?#\\@\s]+)(?:[/?#]|$)""", RegexOption.IGNORE_CASE)
        private val AUTHORITY = Regex("""^(\[[0-9a-fA-F:.]+]|[^:\[\]]+)(?::(\d*))?$""")

        /** Null for anything that is not a plain http(s) address, including one with user information. */
        fun of(url: String?): WebOrigin? {
            val start = url?.let { START.find(it.trim()) } ?: return null
            val scheme = start.groupValues[1].lowercase()
            val parts = AUTHORITY.find(start.groupValues[2]) ?: return null
            val digits = parts.groupValues[2]
            val port =
                when {
                    digits.isNotEmpty() -> digits.toIntOrNull()?.takeIf { it <= MAX_PORT }
                    scheme == "https" -> HTTPS_PORT
                    else -> HTTP_PORT
                } ?: return null
            return WebOrigin(scheme, parts.groupValues[1].lowercase(), port)
        }

        fun same(
            serverUrl: String?,
            pageUrl: String?,
        ): Boolean {
            val server = of(serverUrl) ?: return false
            return server == of(pageUrl)
        }
    }
}
