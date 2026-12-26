// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import org.junit.Assert.assertEquals
import org.junit.Test

class PhonePageTest {
    private val origin = "https://lifttracker.localhost"

    private fun asset(url: String) = (pageRequest("GET", url) as? PageRequest.File)?.asset

    @Test
    fun theRootIsTheIndex() {
        assertEquals("web/index.html", asset("$origin/"))
        assertEquals("web/index.html", asset(origin))
        assertEquals("web/index.html", asset("$origin/?a=/../b#/workout"))
    }

    @Test
    fun queryAndFragmentAreIgnored() {
        assertEquals("web/assets/index-a1.js", asset("$origin/assets/index-a1.js?v=2#x"))
        assertEquals("web/a b+c.svg", asset("$origin/a%20b+c.svg"))
    }

    @Test
    fun mimeTypesFollowTheName() {
        val types =
            mapOf(
                "a.js" to "text/javascript",
                "a.css" to "text/css",
                "a.json" to "application/json",
                "a.svg" to "image/svg+xml",
                "a.webp" to "image/webp",
                "a.woff2" to "font/woff2",
                "a.webmanifest" to "application/manifest+json",
                "a.png" to "image/png",
                "a.bin" to "application/octet-stream",
            )
        types.forEach { (name, type) ->
            assertEquals(type, (pageRequest("GET", "$origin/$name") as PageRequest.File).mimeType)
        }
    }

    @Test
    fun otherOriginsGoToTheNetwork() {
        listOf(
            "https://godofpolenta.github.io/liftTracker/animations/a.webp",
            "http://lifttracker.localhost/index.html",
            "https://lifttracker.localhost:8443/",
            "https://lifttracker.localhost.example.org/",
        ).forEach { assertEquals(it, PageRequest.Elsewhere, pageRequest("GET", it)) }
    }

    @Test
    fun pathsThatLeaveTheFolderAreMissing() {
        listOf(
            "/../secret",
            "/a/../../b",
            "/%2e%2e/b",
            "/a%2F..%2Fb",
            "/a//b",
            "/a/",
            "/./a",
            "/a%5Cb",
            "/%zz",
        ).forEach { assertEquals(it, PageRequest.Missing, pageRequest("GET", origin + it)) }
    }

    @Test
    fun onlyGetAndHead() {
        assertEquals(PageRequest.Missing, pageRequest("POST", "$origin/index.html"))
        assertEquals(true, (pageRequest("HEAD", "$origin/") as PageRequest.File).headOnly)
    }
}
