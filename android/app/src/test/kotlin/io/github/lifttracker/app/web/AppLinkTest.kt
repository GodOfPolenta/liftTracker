// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AppLinkTest {
    @Test
    fun aRoutineLinkGivesThePagesPath() {
        assertEquals("/routine/AZaz09_-", linkPath("lifttracker://routine/AZaz09_-"))
        val longest = "a".repeat(60_000)
        assertEquals("/routine/$longest", linkPath("lifttracker://routine/$longest"))
    }

    @Test
    fun anInvitationOfACoachGivesThePagesPath() {
        val data = "7KQ4-M2XD-aHR0cHM6Ly9saWZ0LmV4YW1wbGUub3Jn"
        assertEquals("/coach/$data", linkPath("lifttracker://coach/$data"))
    }

    @Test
    fun anythingElseIsIgnored() {
        val refused =
            listOf(
                null,
                "",
                "lifttracker://routine",
                "lifttracker://routine/",
                "lifttracker://routine/abcdefg",
                "lifttracker://routine/" + "a".repeat(60_001),
                "lifttracker://routine/abcdefgh/",
                "lifttracker://routine/abcdefgh/more",
                "lifttracker://routine/abcdefgh?x=1",
                "lifttracker://routine/abcdefgh#x",
                "lifttracker://routine/abcd'+efgh",
                "lifttracker://routine/abcdefgh\n",
                "lifttracker://routine/abcd%20efgh",
                "lifttracker://routine:80/abcdefgh",
                "lifttracker://gym/abcdefgh",
                "lifttracker://pair?server=https://example.org&code=abcdefgh",
                "https://routine/abcdefgh",
                "routine/abcdefgh",
            )
        refused.forEach { assertNull(it, linkPath(it)) }
    }

    @Test
    fun aLinkWaitsForThePageAndIsGivenOnce() {
        val link = WaitingLink()
        val scripts = mutableListOf<String>()
        link.keep("/routine/abcdefgh")
        link.deliver(ready = false, scripts::add)
        assertEquals(emptyList<String>(), scripts)
        link.deliver(ready = true, scripts::add)
        link.deliver(ready = true, scripts::add)
        assertEquals(listOf("location.hash = '/routine/abcdefgh'"), scripts)
    }

    @Test
    fun onlyTheLastLinkIsKept() {
        val link = WaitingLink()
        val scripts = mutableListOf<String>()
        link.keep("/routine/first000")
        link.keep("/routine/second00")
        link.deliver(ready = true, scripts::add)
        assertEquals(listOf("location.hash = '/routine/second00'"), scripts)
    }

    @Test
    fun onlyTextOfAReasonableSizeIsShared() {
        assertEquals(true, isShareable("https://example.org/#/routine/abcdefgh"))
        assertEquals(true, isShareable("a".repeat(64 * 1024)))
        assertEquals(false, isShareable("  \n"))
        assertEquals(false, isShareable("a".repeat(64 * 1024 + 1)))
        assertEquals(false, isShareable("\u00e8".repeat(40_000)))
    }
}
