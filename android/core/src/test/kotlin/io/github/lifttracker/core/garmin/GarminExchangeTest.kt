// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.garmin

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** The same files are read by the tests of the watch app, `garmin/test/`: what one side writes the other reads. */
class GarminExchangeTest {
    private val watch = "4f1c2a9be07d"

    private fun file(name: String) = checkNotNull(javaClass.getResource("/garmin/$name")).readText().trim()

    @Test
    fun `the answer the watch reads`() {
        assertEquals(file("answer.json"), GarminAnswer.body(file("snapshot.json"), watch, 0))
    }

    @Test
    fun `the routines the watch reads`() {
        val routines = GarminRoutines.parse(file("routines.json"))!!
        val texts = routines.routines.entries.joinToString(",") { (number, routine) -> "[$number,$routine]" }
        assertEquals(file("routines-watch.json"), """{"r":${routines.list},"g":[$texts]}""")
    }

    @Test
    fun `the request the watch writes`() {
        val request = GarminRequest.parse(file("request.json").encodeToByteArray(), watch, 1797955000000)!!
        assertEquals(
            """{"schema":"lifttracker.watch-events/1","watch":"$watch","events":[""" +
                """{"seq":1,"workout":"w1","set":"b","type":"done","load":12.5,"reps":10,"at_ms":1797955000000}]}""",
            request.messages.first(),
        )
    }
}
