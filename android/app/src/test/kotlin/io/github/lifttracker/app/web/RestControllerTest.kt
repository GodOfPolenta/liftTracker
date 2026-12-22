// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import org.junit.Assert.assertEquals
import org.junit.Test

private class FakeSink : RestSink {
    val calls = mutableListOf<String>()
    var shown: Rest? = null

    override fun show(rest: Rest) {
        shown = rest
        calls += "show ${rest.title} ${rest.endEpochMs}"
    }

    override fun cancel() {
        shown = null
        calls += "cancel"
    }
}

class RestControllerTest {
    private val sink = FakeSink()
    private var now = 1_000_000L
    private val controller = RestController(sink) { now }

    @Test
    fun aRestInTheFutureIsShown() {
        controller.start(1_090_000.0, "Squat", "100 kg x 5")
        assertEquals(Rest(1_090_000, "Squat", "100 kg x 5"), sink.shown)
    }

    @Test
    fun aNewRestReplacesThePreviousOne() {
        controller.start(1_090_000.0, "Squat", "")
        controller.start(1_120_000.0, "Bench", "")
        assertEquals(listOf("cancel", "show Squat 1090000", "cancel", "show Bench 1120000"), sink.calls)
    }

    @Test
    fun stopCancelsAndANewRestCanFollow() {
        controller.start(1_090_000.0, "Squat", "")
        controller.stop()
        assertEquals(null, sink.shown)
        now = 1_100_000
        controller.start(1_160_000.0, "Bench", "")
        assertEquals("Bench", sink.shown?.title)
    }

    @Test
    fun anEndAlreadyPassedIsNotShownButStillReplaces() {
        controller.start(1_090_000.0, "Squat", "")
        controller.start(now.toDouble(), "Bench", "")
        controller.start(999_000.0, "Row", "")
        assertEquals(null, sink.shown)
        assertEquals(listOf("cancel", "show Squat 1090000", "cancel", "cancel"), sink.calls)
    }

    @Test
    fun aNumberThatIsNotATimeIsIgnored() {
        controller.start(Double.NaN, "Squat", "")
        controller.start(Double.POSITIVE_INFINITY, "Squat", "")
        assertEquals(null, sink.shown)
    }
}
