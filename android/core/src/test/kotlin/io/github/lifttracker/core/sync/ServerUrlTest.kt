// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sync

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ServerUrlTest {
    @Test
    fun `normalizes and rejects`() {
        assertEquals("http://192.168.1.5:8000", ServerUrl.normalize("  http://192.168.1.5:8000/ "))
        assertEquals("https://example.org", ServerUrl.normalize("https://example.org"))
        assertNull(ServerUrl.normalize(""))
        assertNull(ServerUrl.normalize("192.168.1.5:8000"))
        assertNull(ServerUrl.normalize("ftp://host"))
        assertNull(ServerUrl.normalize("http://"))
        assertNull(ServerUrl.normalize("http://host?x=1"))
    }

    @Test
    fun `private ranges`() {
        listOf(
            "10.0.0.1",
            "10.255.255.255",
            "172.16.0.1",
            "172.31.255.255",
            "192.168.0.10",
            "100.64.0.1",
            "100.127.255.255",
            "localhost",
            "nas.local",
            "127.0.0.1",
            "::1",
            "fd12::1",
        ).forEach { assertTrue(ServerUrl.isPrivateHost(it), it) }
    }

    @Test
    fun `public hosts`() {
        listOf(
            "172.15.0.1",
            "172.32.0.1",
            "192.169.0.1",
            "100.63.0.1",
            "100.128.0.1",
            "8.8.8.8",
            "example.org",
            "1.2.3",
        ).forEach { assertFalse(ServerUrl.isPrivateHost(it), it) }
    }

    @Test
    fun `warns only for http to a public host`() {
        assertTrue(ServerUrl.needsCleartextWarning("http://example.org:8000"))
        assertTrue(ServerUrl.needsCleartextWarning("HTTP://8.8.8.8"))
        assertFalse(ServerUrl.needsCleartextWarning("https://example.org"))
        assertFalse(ServerUrl.needsCleartextWarning("http://192.168.1.2:8000"))
        assertFalse(ServerUrl.needsCleartextWarning("http://truenas.local"))
        assertFalse(ServerUrl.needsCleartextWarning("http://[::1]:8000"))
    }
}
