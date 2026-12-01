// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sync

import java.net.URI

/** Parsing and checks for the server address the user types in (docs/api.md, transport). */
object ServerUrl {
    private const val IPV4_PARTS = 4
    private const val OCTET_MAX = 255

    /** Trims, drops trailing slashes and checks scheme and host; null when it is not a usable http(s) URL. */
    fun normalize(raw: String): String? {
        val text = raw.trim().trimEnd('/')
        val uri = runCatching { URI(text) }.getOrNull()
        val scheme = uri?.scheme?.lowercase()
        val valid =
            uri != null &&
                (scheme == "http" || scheme == "https") &&
                !uri.host.isNullOrEmpty() &&
                uri.rawQuery == null &&
                uri.rawFragment == null
        return if (valid) text else null
    }

    fun hostOf(url: String): String? =
        runCatching { URI(url).host }
            .getOrNull()
            ?.removePrefix("[")
            ?.removeSuffix("]")
            ?.lowercase()

    fun isHttp(url: String): Boolean = url.trim().startsWith("http://", ignoreCase = true)

    /**
     * True for hosts that stay on the local network: 10/8, 172.16/12, 192.168/16, 100.64/10 (CGNAT, Tailscale),
     * loopback, link-local, `localhost`, `*.local`, and IPv6 loopback / unique-local / link-local.
     */
    fun isPrivateHost(host: String): Boolean {
        val h = host.lowercase().removePrefix("[").removeSuffix("]")
        val octets = parseIpv4(h)
        return when {
            octets != null -> isPrivateIpv4(octets)
            h == "localhost" || h.endsWith(".local") -> true
            ':' in h -> h == "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")
            else -> false
        }
    }

    /** True when the traffic would cross the internet in clear text (http:// to a non-private host). */
    fun needsCleartextWarning(url: String): Boolean {
        if (!isHttp(url)) return false
        val host = hostOf(url) ?: return false
        return !isPrivateHost(host)
    }

    private fun parseIpv4(host: String): List<Int>? {
        val parts = host.split('.')
        if (parts.size != IPV4_PARTS) return null
        val numbers = parts.map { p -> p.takeIf { it.isNotEmpty() && it.all(Char::isDigit) }?.toIntOrNull() }
        return if (numbers.any { it == null || it > OCTET_MAX }) null else numbers.filterNotNull()
    }

    @Suppress("MagicNumber")
    private fun isPrivateIpv4(o: List<Int>): Boolean =
        when (o[0]) {
            10, 127 -> true
            172 -> o[1] in 16..31
            192 -> o[1] == 168
            100 -> o[1] in 64..127
            169 -> o[1] == 254
            else -> false
        }
}
