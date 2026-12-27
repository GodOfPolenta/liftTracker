// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SaveResultTest {
    @Test
    fun thePageGetsTheWordOfTheContract() {
        assertEquals(
            listOf("saved", "closed", "failed").map {
                "window.LiftTrackerFiles && window.LiftTrackerFiles.saved('$it')"
            },
            SaveResult.entries.map(::savedScript),
        )
    }

    @Test
    fun theAppSpeaksForAMissingPageAndForFailures() {
        assertFalse(needsNotice(SaveResult.SAVED, pageTold = true))
        assertFalse(needsNotice(SaveResult.CLOSED, pageTold = true))
        assertTrue(needsNotice(SaveResult.FAILED, pageTold = true))
        SaveResult.entries.forEach { assertTrue(needsNotice(it, pageTold = false)) }
    }

    @Test
    fun aShorterDocumentIsIncomplete() {
        assertFalse(isComplete(written = 10, stored = 0))
        assertTrue(isComplete(written = 10, stored = 10))
        assertTrue(isComplete(written = 10, stored = -1))
        assertTrue(isComplete(written = 10, stored = null))
    }
}
