// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

private const val HEARD = "window.LiftTrackerVoice && window.LiftTrackerVoice.heard('heard', "

class HeardResultTest {
    private fun textOf(script: String) =
        Json.parseToJsonElement(script.removePrefix(HEARD).removeSuffix(")")).jsonPrimitive.content

    @Test
    fun thePageGetsTheWordOfTheContract() {
        assertEquals(
            listOf("heard", "closed", "missing").map {
                "window.LiftTrackerVoice && window.LiftTrackerVoice.heard('$it', \"\")"
            },
            HeardResult.entries.map { heardScript(it) },
        )
    }

    @Test
    fun theWordsStayInsideTheString() {
        val words = "a\"b'c\\d\ne\u2028f\u2029g</script>"
        val script = heardScript(HeardResult.HEARD, words)
        assertEquals(words, textOf(script))
        listOf("\n", "\u2028", "\u2029", "</").forEach { assertFalse(script.contains(it)) }
    }

    @Test
    fun aLongTextIsCut() {
        assertEquals("a".repeat(4000), textOf(heardScript(HeardResult.HEARD, "a".repeat(5000))))
        // The character of two that would be cut in half goes whole.
        val words = "a".repeat(3999) + "\uD83D\uDCAA"
        assertEquals("a".repeat(3999), textOf(heardScript(HeardResult.HEARD, words)))
    }

    @Test
    fun onlyALanguageTagIsPassedOn() {
        listOf("it", "it-IT", "en-GB", "zh-Hant-TW", "es-419").forEach { assertEquals(it, languageTag(it)) }
        listOf(null, "", "i", "italiano", "it_IT", "it-", "it-IT\n", "it IT").forEach {
            assertNull(languageTag(it))
        }
    }
}
