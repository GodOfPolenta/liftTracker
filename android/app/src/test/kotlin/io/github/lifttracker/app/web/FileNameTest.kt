// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import org.junit.Assert.assertEquals
import org.junit.Test

class FileNameTest {
    @Test
    fun aPlainNameStays() {
        assertEquals("lifttracker-2026-12-27.json", safeFileName("lifttracker-2026-12-27.json"))
    }

    @Test
    fun noPathAndNoHiddenFile() {
        assertEquals("_.._a_b.json", safeFileName("../../a\\b.json"))
        assertEquals("a_b_.json", safeFileName(" a:b\n.json "))
    }

    @Test
    fun anEmptyNameGetsOne() {
        listOf(null, "", "  ", "..").forEach { assertEquals("lifttracker.json", safeFileName(it)) }
    }

    @Test
    fun aLongNameKeepsItsExtension() {
        val name = safeFileName("a".repeat(300) + ".json")
        assertEquals(100, name.length)
        assertEquals("a".repeat(95) + ".json", name)
    }
}
