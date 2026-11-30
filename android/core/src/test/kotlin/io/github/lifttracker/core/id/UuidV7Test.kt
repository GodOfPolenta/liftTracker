// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.id

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.util.UUID

class UuidV7Test {
    @Test
    fun `has version 7 and RFC variant`() {
        val uuid = UUID.fromString(UuidV7.generate())
        assertEquals(7, uuid.version())
        assertEquals(2, uuid.variant())
    }

    @Test
    fun `encodes the timestamp and sorts by time`() {
        val a = UuidV7.generate(1_700_000_000_000)
        val b = UuidV7.generate(1_700_000_000_001)
        assertEquals(1_700_000_000_000, UuidV7.timestampOf(a))
        assertTrue(a < b)
        assertNotEquals(UuidV7.generate(1), UuidV7.generate(1))
    }
}
