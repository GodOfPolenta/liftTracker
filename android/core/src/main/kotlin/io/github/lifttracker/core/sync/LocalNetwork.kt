// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sync

import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress

/** Which servers Android 17 lets an app reach only with the local network permission. */
object LocalNetwork {
    /** fc00::/7, the unique local addresses of IPv6. */
    private const val UNIQUE_LOCAL_MASK = 0xfe
    private const val UNIQUE_LOCAL_PREFIX = 0xfc

    /**
     * True when [url] names a `.local` host, or one with at least one address on the local network; the name
     * alone does not tell, a public one may resolve to a private address. False when [resolve] fails.
     */
    fun needsAccess(
        url: String,
        resolve: (host: String) -> List<InetAddress>,
    ): Boolean {
        val host = ServerUrl.hostOf(url)?.removeSuffix(".")
        return when {
            host == null || host == "localhost" -> false
            // Resolving such a name already needs the permission.
            host.endsWith(".local") -> true
            else -> runCatching { resolve(host) }.getOrDefault(emptyList()).any(::isLocal)
        }
    }

    /** Loopback is never blocked. */
    private fun isLocal(address: InetAddress): Boolean =
        when {
            address.isLoopbackAddress -> false
            address is Inet4Address -> address.hostAddress?.let(ServerUrl::isPrivateHost) == true
            address is Inet6Address ->
                address.isLinkLocalAddress ||
                    address.address.first().toInt() and UNIQUE_LOCAL_MASK == UNIQUE_LOCAL_PREFIX
            else -> false
        }
}
