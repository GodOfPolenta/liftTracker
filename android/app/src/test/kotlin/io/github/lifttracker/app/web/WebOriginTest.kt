// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WebOriginTest {
    private val server = "http://server.example:8000"

    @Test
    fun pagesOfTheServerHaveItsOrigin() {
        assertTrue(WebOrigin.same(server, "http://server.example:8000/"))
        assertTrue(WebOrigin.same(server, "http://server.example:8000/#/workout?a=b|c"))
        assertTrue(WebOrigin.same("HTTP://Home.Example/lifttracker", "http://home.example:80/x"))
        assertTrue(WebOrigin.same("https://lift.example.org:443", "https://lift.example.org"))
        assertTrue(WebOrigin.same("http://[fd00::1]:8000", "http://[fd00::1]:8000/"))
    }

    @Test
    fun anotherSchemeHostOrPortIsAnotherOrigin() {
        assertFalse(WebOrigin.same(server, "https://server.example:8000/"))
        assertFalse(WebOrigin.same(server, "http://other.example:8000/"))
        assertFalse(WebOrigin.same(server, "http://server.example/"))
        assertFalse(WebOrigin.same("http://home.example", "http://home.example.example.org/"))
    }

    @Test
    fun trickyAndForeignAddressesAreRefused() {
        assertFalse(WebOrigin.same(server, "http://server.example:8000@example.org/"))
        assertFalse(WebOrigin.same(server, "http://example.org/?u=http://server.example:8000/"))
        assertFalse(WebOrigin.same(server, "about:blank"))
        assertFalse(WebOrigin.same(server, "data:text/html,hello"))
        assertFalse(WebOrigin.same(server, null))
        assertFalse(WebOrigin.same(null, null))
        assertNull(WebOrigin.of("http://host:99999/"))
        assertNull(WebOrigin.of("file:///sdcard/a.html"))
    }

    @Test
    fun theDefaultPortFollowsTheScheme() {
        assertEquals(WebOrigin("http", "a", 80), WebOrigin.of("http://a"))
        assertEquals(WebOrigin("https", "a", 443), WebOrigin.of("https://a/"))
    }
}
