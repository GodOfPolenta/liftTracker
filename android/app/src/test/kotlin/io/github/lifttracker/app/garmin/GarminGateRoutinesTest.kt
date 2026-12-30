// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.garmin

import io.github.lifttracker.app.treadmill.MemoryKeyValues
import io.github.lifttracker.core.garmin.GarminKey
import io.github.lifttracker.core.garmin.GarminRead
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GarminGateRoutinesTest {
    private val key = (0..31).joinToString("") { (it % 16).toString(16) }

    private val received = mutableListOf<String>()
    private var snapshot: String? = """{"schema":"lifttracker.watch/1","acks":{},"workout":null}"""
    private var routines: String? = null
    private val gate =
        GarminGate(MemoryKeyValues(), { 1_000 }, { 1_797_955_088_000 }, { snapshot }, { routines }, received::add)

    private fun ask(body: String) = gate.answer(GarminRead.Request(key, body.encodeToByteArray()))

    private fun message(made: Long) =
        """{"schema":"lifttracker.watch-routines/1","made_ms":$made,"routines":[{"about":"a","workout":""" +
            """{"id":"p1","name":"Push","rest_end_ms":null,"loads":[],"exercises":[],"sets":[]}}]}"""

    private fun allowed() {
        ask("""{"v":0}""")
        gate.allow("0291")
    }

    private fun number(body: String) = Regex("""\["p1",(\d+),""").find(body)!!.groupValues[1]

    @Test
    fun `routines only between workouts and to a watch that knows them`() {
        allowed()
        routines = message(1_000)
        assertFalse(""""r":{""" in ask("""{"v":0}""").body)
        val list = ask("""{"v":0,"r":""}""").body
        assertTrue(list, """"r":{"m":"1000","i":[["p1",""" in list)
        assertFalse(""""r":{""" in ask("""{"v":0,"r":"1000"}""").body)

        val routine = ask("""{"v":0,"r":"1000","g":${number(list)}}""").body
        assertTrue(routine, """"g":[${number(list)},{"n":"Push",""" in routine)
        assertFalse(""""g":""" in ask("""{"v":0,"r":"1000","g":1}""").body)

        snapshot =
            """{"schema":"lifttracker.watch/1","acks":{},"workout":{"id":"w","name":"n","rest_end_ms":null,""" +
            """"loads":[],"exercises":[],"sets":[]}}"""
        val during = ask("""{"v":0,"r":"","g":${number(list)}}""").body
        assertFalse(during, """"r":{""" in during || """"g":""" in during)
    }

    @Test
    fun `the list in use is told once, until something changes`() {
        allowed()
        routines = message(1_000)
        received.clear()
        val body = """{"v":0,"r":"1000","u":"1000"}"""
        val held = """{"schema":"lifttracker.watch-events/1","watch":"9f9f5111f7b2","routines":1000,"events":[]}"""

        ask(body)
        ask(body)
        assertEquals(listOf(held.replace("9f9f5111f7b2", GarminKey.watchId(key))), received)

        routines = message(2_000)
        ask(body)
        assertEquals(2, received.size)

        gate.allow("0291")
        gate.forget()
        allowed()
        received.clear()
        ask(body)
        assertEquals(1, received.size)
    }

    @Test
    fun `events carry the list in use and it is not told again`() {
        allowed()
        received.clear()
        ask("""{"v":0,"u":"1000","e":[[1,"e","w","",10,-1,-1,-1]]}""")
        ask("""{"v":0,"u":"1000"}""")
        assertEquals(1, received.size)
        assertTrue(received.single(), """"routines":1000,"events":[{""" in received.single())
    }

    @Test
    fun `the list in use waits for the page`() {
        allowed()
        received.clear()
        snapshot = null
        ask("""{"v":0,"u":"1000"}""")
        assertTrue(received.isEmpty())
    }
}
