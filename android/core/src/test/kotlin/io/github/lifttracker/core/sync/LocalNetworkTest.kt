// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sync

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.InetAddress
import java.net.UnknownHostException

class LocalNetworkTest {
    /** Addresses written as numbers, so that nothing is looked up. */
    private fun resolvesTo(vararg addresses: String): (String) -> List<InetAddress> =
        { _ -> addresses.map(InetAddress::getByName) }

    private fun needs(vararg addresses: String) =
        LocalNetwork.needsAccess("https://nas.example.org", resolvesTo(*addresses))

    @Test
    fun `local IPv4 ranges`() {
        listOf(
            "10.0.0.1",
            "172.16.0.1",
            "172.31.255.255",
            "192.168.1.10",
            "100.64.0.1",
            "100.127.255.255",
            "169.254.1.1",
        ).forEach { assertTrue(needs(it), it) }
    }

    @Test
    fun `local IPv6 addresses`() {
        listOf("fe80::1", "febf::1", "fc00::1", "fd12:3456::1").forEach { assertTrue(needs(it), it) }
    }

    @Test
    fun `public addresses`() {
        listOf("8.8.8.8", "172.32.0.1", "100.128.0.1", "2001:4860:4860::8888", "fec0::1", "fe00::1")
            .forEach { assertFalse(needs(it), it) }
    }

    @Test
    fun `one local address among several is enough`() {
        assertTrue(needs("8.8.8.8", "192.168.1.10"))
    }

    @Test
    fun `loopback is not blocked`() {
        val never: (String) -> List<InetAddress> = { error("resolved") }
        assertFalse(LocalNetwork.needsAccess("http://localhost:8000", never))
        assertFalse(LocalNetwork.needsAccess("http://127.0.0.1:8000", resolvesTo("127.0.0.1")))
        assertFalse(LocalNetwork.needsAccess("http://[::1]:8000", resolvesTo("::1")))
    }

    @Test
    fun `dot local names need it without resolving`() {
        val never: (String) -> List<InetAddress> = { error("resolved") }
        assertTrue(LocalNetwork.needsAccess("http://NAS.local:8000", never))
        assertTrue(LocalNetwork.needsAccess("http://nas.local.", never))
    }

    @Test
    fun `resolves the host alone, without brackets`() {
        val asked = mutableListOf<String>()
        val record: (String) -> List<InetAddress> = {
            asked += it
            emptyList()
        }
        LocalNetwork.needsAccess("https://Example.org:8443/path", record)
        LocalNetwork.needsAccess("http://[fd12::1]:8000", record)
        assertTrue(asked == listOf("example.org", "fd12::1"), asked.toString())
    }

    @Test
    fun `failed resolution and unusable addresses`() {
        assertFalse(LocalNetwork.needsAccess("https://nas.example.org") { throw UnknownHostException(it) })
        assertFalse(LocalNetwork.needsAccess("", resolvesTo("192.168.1.10")))
        assertFalse(LocalNetwork.needsAccess("not a url", resolvesTo("192.168.1.10")))
    }
}
