// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class GarminRequestTest {
    private fun parse(body: String) = GarminRequest.parse(body.encodeToByteArray(), "4f1c2a9be07d", 1797955088000)

    @Test
    fun `events, heart rate and live value become the messages of a watch`() {
        val request =
            parse(
                """{"v":1804289383,"b":131,"e":[[13,"d","w1","s1",1797955080,22500,8,-1],
                |[14,"u","w1","s1",1797955083,-1,-1,-1],[15,"s","w1","s2",1797955090,-1,-1,-1],
                |[16,"d","w1","s2",1797955120,-1,-1,30]],"hw":"w1","h":[1797955075,128,1797955080,131]}
                """.trimMargin(),
            )!!

        assertEquals(1804289383, request.v)
        assertEquals(
            listOf(
                """{"schema":"lifttracker.watch-events/1","watch":"4f1c2a9be07d","events":[""" +
                    """{"seq":13,"workout":"w1","set":"s1","type":"done","load":22.5,"reps":8,""" +
                    """"at_ms":1797955080000},""" +
                    """{"seq":14,"workout":"w1","set":"s1","type":"undo","at_ms":1797955083000},""" +
                    """{"seq":15,"workout":"w1","set":"s2","type":"start","at_ms":1797955090000},""" +
                    """{"seq":16,"workout":"w1","set":"s2","type":"done","load":null,"reps":null,""" +
                    """"duration_s":30,"at_ms":1797955120000}]}""",
                """{"schema":"lifttracker.watch-heart/1","watch":"4f1c2a9be07d","workout":"w1",""" +
                    """"samples":[[1797955075,128],[1797955080,131]]}""",
                """{"schema":"lifttracker.watch-live/1","watch":"4f1c2a9be07d","bpm":131,"at_ms":1797955088000}""",
            ),
            request.messages,
        )
    }

    @Test
    fun `begin and end are of the whole workout`() {
        val request =
            parse(
                """{"v":0,"u":"1797950000000","r":"","g":7,"e":[[1,"b","w1","p1",10,-1,-1,-1,["a:right","a:left"]],
                |[2,"e","w1","",20,-1,-1,-1]]}
                """.trimMargin(),
            )!!

        assertEquals(
            listOf(
                """{"schema":"lifttracker.watch-events/1","watch":"4f1c2a9be07d","routines":1797950000000,""" +
                    """"events":[{"seq":1,"workout":"w1","type":"begin","from":"p1","sets":["a:right","a:left"],""" +
                    """"at_ms":10000},{"seq":2,"workout":"w1","type":"end","at_ms":20000}]}""",
            ),
            request.messages,
        )
        assertEquals("", request.listReceived)
        assertEquals(1797950000000, request.routinesMadeMs)
        assertEquals(7, request.missing)
        assertTrue(request.hasEvents)
    }

    @Test
    fun `routines fields may be absent or empty`() {
        val request = parse("""{"v":0,"u":""}""")!!
        assertNull(request.listReceived)
        assertNull(request.routinesMadeMs)
        assertNull(request.missing)
    }

    @Test
    fun `whole loads stay whole`() {
        val message = parse("""{"v":0,"e":[[1,"d","w","s",10,22000,8,-1]]}""")!!.messages.single()
        assertEquals(true, """"load":22,""" in message)
    }

    @Test
    fun `nothing to say gives no message`() {
        assertEquals(GarminRequest(0, emptyList()), parse("""{"v":0}"""))
        assertEquals(GarminRequest(7, emptyList()), parse("""{"v":7,"e":[],"hw":"w","h":[]}"""))
    }

    @Test
    fun `malformed bodies`() {
        val event = """[1,"d","w","s",10,-1,-1,-1]"""
        listOf(
            "",
            "[]",
            "{",
            "{}",
            """{"v":"0"}""",
            """{"v":1.5}""",
            """{"v":-1}""",
            """{"v":0,"e":{}}""",
            """{"v":0,"e":[[1,"d","w","s",10,-1,-1]]}""",
            """{"v":0,"e":[[1,"x","w","s",10,-1,-1,-1]]}""",
            """{"v":0,"e":[[0,"d","w","s",10,-1,-1,-1]]}""",
            """{"v":0,"e":[[1,"d","","s",10,-1,-1,-1]]}""",
            """{"v":0,"e":[[1,"d",5,"s",10,-1,-1,-1]]}""",
            """{"v":0,"e":[[1,"d","w","s",10,22.5,8,-1]]}""",
            """{"v":0,"e":[[1,"d","w","s",10,-2,8,-1]]}""",
            """{"v":0,"e":[[1,"d","w","s",0,-1,-1,-1]]}""",
            """{"v":0,"e":[$event,$event]}""",
            """{"v":0,"e":[${(1..21).joinToString { """[$it,"u","w","s",10,-1,-1,-1]""" }}]}""",
            """{"v":0,"h":[10,120]}""",
            """{"v":0,"hw":"w","h":[10]}""",
            """{"v":0,"hw":"w","h":[10,120,10,121]}""",
            """{"v":0,"hw":"w","h":[10,120,9,121]}""",
            """{"v":0,"hw":"w","h":[10,0]}""",
            """{"v":0,"hw":"w","h":[${(1..61).joinToString { "$it,100" }}]}""",
            """{"v":0,"b":0}""",
            """{"v":0,"e":[[1,"b","w","p",10,-1,-1,-1]]}""",
            """{"v":0,"e":[[1,"b","w","",10,-1,-1,-1,[]]]}""",
            """{"v":0,"e":[[1,"b","w","p",10,-1,-1,-1,"a"]]}""",
            """{"v":0,"e":[[1,"b","w","p",10,-1,-1,-1,[""]]]}""",
            """{"v":0,"e":[[1,"b","w","p",10,-1,-1,-1,[1]]]}""",
            """{"v":0,"e":[[1,"e","w","",10,-1,-1,-1,[]]]}""",
            """{"v":0,"e":[[1,"e","","",10,-1,-1,-1]]}""",
            """{"v":0,"r":5}""",
            """{"v":0,"r":"${"1".repeat(21)}"}""",
            """{"v":0,"u":5}""",
            """{"v":0,"u":"-1"}""",
            """{"v":0,"u":"${"9".repeat(30)}"}""",
            """{"v":0,"g":0}""",
            """{"v":0,"g":"1"}""",
            """{"v":0,"hw":"w","h":[10,300]}""",
            "[".repeat(60_000),
        ).forEach { assertNull(parse(it), it.take(80)) }
    }

    @Test
    fun `bytes that are not UTF-8`() {
        assertNull(GarminRequest.parse(byteArrayOf(-1, -2), "w", 0))
    }
}
