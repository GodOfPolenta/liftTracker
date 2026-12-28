// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class GarminKeyTest {
    private val key = "0123456789abcdef0123456789abcdef"

    @Test
    fun `a key is exactly 32 lower case hex digits`() {
        assertTrue(GarminKey.isValid(key))
        listOf("", key.drop(1), key + "0", key.uppercase(), key.drop(1) + "g", " " + key.drop(1)).forEach {
            assertFalse(GarminKey.isValid(it), it)
        }
    }

    @Test
    fun `the code is the first four hex digits modulo 10000`() {
        assertEquals("0291", GarminKey.code(key))
        assertEquals("5535", GarminKey.code("ffff" + key.drop(4)))
        assertEquals("0000", GarminKey.code("2710" + key.drop(4)))
    }

    @Test
    fun `the watch id is the start of the SHA-256 of the key's text`() {
        // printf '%s' 0123456789abcdef0123456789abcdef | sha256sum
        assertEquals("3eb1bd439947", GarminKey.watchId("0123456789abcdef0123456789abcdef"))
    }
}
