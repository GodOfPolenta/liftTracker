// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** `recording`: the set of a machine session still running. */
class WatchRecordingTest {
    @Test
    fun `recording is read and false when absent`() {
        val snapshot =
            WatchSnapshot.parse(
                """{"schema":"lifttracker.watch/1","workout":{"id":"w","exercises":[{"name":"Treadmill"}],
                "sets":[{"id":"a","ex":0,"recording":true},{"id":"b","ex":0}]}}""",
            )!!
        assertEquals(listOf(true, false), snapshot.workout!!.sets.map { it.recording })
    }
}
