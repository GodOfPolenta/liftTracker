// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.garmin

import io.github.lifttracker.app.treadmill.MemoryKeyValues
import io.github.lifttracker.core.garmin.GarminRead
import io.github.lifttracker.core.garmin.GarminStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GarminGateTest {
    private val key = "0123456789abcdef0123456789abcdef"
    private val other = "ffff456789abcdef0123456789abcdef"

    private var elapsed = 1_000L
    private val received = mutableListOf<String>()
    private val values = MemoryKeyValues()
    private var snapshot: String? = """{"schema":"lifttracker.watch/1","acks":{},"workout":null}"""
    private val gate =
        GarminGate(values, { elapsed }, { 1_797_955_088_000 }, { snapshot }, { null }, received::add)

    private fun ask(
        key: String?,
        body: String = """{"v":0,"b":120}""",
    ) = gate.answer(GarminRead.Request(key, body.encodeToByteArray()))

    @Test
    fun `an unknown key is refused and asked about until allowed`() {
        assertEquals(GarminStatus.FORBIDDEN, ask(key).status)
        assertEquals("0291", gate.asking)
        assertFalse(gate.connected)
        assertTrue(received.isEmpty())

        gate.allow("0291")
        assertNull(gate.asking)
        val reply = ask(key)
        assertEquals(GarminStatus.OK, reply.status)
        assertTrue(reply.body, reply.body.startsWith("""{"v":"""))
        assertEquals(1, received.size)
        assertTrue(gate.connected)

        elapsed += 30_000
        assertFalse(gate.connected)
    }

    @Test
    fun `no key or a broken one is not asked about`() {
        listOf(null, "", "abc", key.uppercase()).forEach {
            assertEquals(GarminStatus.FORBIDDEN, ask(it).status)
            assertNull(gate.asking)
        }
    }

    @Test
    fun `Back silences that key for a minute`() {
        ask(key)
        gate.refuse("0291")
        elapsed += 59_999
        ask(key)
        assertNull(gate.asking)
        elapsed += 1
        ask(key)
        assertEquals("0291", gate.asking)
    }

    @Test
    fun `a question is not replaced while its watch asks, and goes away when it stops`() {
        ask(key)
        ask(other)
        assertEquals("0291", gate.asking)
        elapsed += 60_000
        assertNull(gate.asking)
        ask(other)
        assertEquals("5535", gate.asking)
        // The code on screen was another one: nothing happens.
        gate.allow("0291")
        assertEquals("5535", gate.asking)
    }

    @Test
    fun `a new watch replaces the old one, and off forgets it`() {
        ask(key)
        gate.allow("0291")
        ask(other)
        gate.allow("5535")
        assertEquals(GarminStatus.FORBIDDEN, ask(key).status)
        assertEquals(GarminStatus.OK, ask(other).status)
        gate.forget()
        assertEquals(GarminStatus.FORBIDDEN, ask(other).status)
    }

    @Test
    fun `an allowed watch with a broken body`() {
        ask(key)
        gate.allow("0291")
        assertEquals(GarminStatus.BAD_REQUEST, ask(key, "{}").status)
        assertFalse(gate.connected)
    }

    @Test
    fun `without the page the messages are taken and no workout is claimed to be over`() {
        ask(key)
        gate.allow("0291")
        snapshot = null
        assertEquals(GarminStatus.UNAVAILABLE, ask(key).status)
        assertEquals(1, received.size)
    }
}
