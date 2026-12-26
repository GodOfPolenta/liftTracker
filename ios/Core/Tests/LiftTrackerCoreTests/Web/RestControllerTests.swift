// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

private final class FakeSink: RestSink {
    var calls: [String] = []
    var shown: Rest?

    func show(_ rest: Rest) {
        shown = rest
        calls.append("show \(rest.title) \(rest.endEpochMs)")
    }

    func cancel() {
        shown = nil
        calls.append("cancel")
    }
}

private final class Clock {
    var now: Int64 = 1_000_000
}

struct RestControllerTests {
    private let sink = FakeSink()
    private let clock = Clock()
    private let controller: RestController

    init() {
        let clock = clock
        controller = RestController(sink: sink) { clock.now }
    }

    @Test func aRestInTheFutureIsShown() {
        controller.start(endEpochMs: 1_090_000, title: "Squat", text: "100 kg x 5")
        #expect(sink.shown == Rest(endEpochMs: 1_090_000, title: "Squat", text: "100 kg x 5", startEpochMs: 1_000_000))
    }

    @Test func aNewRestReplacesThePreviousOne() {
        controller.start(endEpochMs: 1_090_000, title: "Squat", text: "")
        controller.start(endEpochMs: 1_120_000, title: "Bench", text: "")
        #expect(sink.calls == ["cancel", "show Squat 1090000", "cancel", "show Bench 1120000"])
    }

    @Test func stopCancelsAndANewRestCanFollow() {
        controller.start(endEpochMs: 1_090_000, title: "Squat", text: "")
        controller.stop()
        #expect(sink.shown == nil)
        clock.now = 1_100_000
        controller.start(endEpochMs: 1_160_000, title: "Bench", text: "")
        #expect(sink.shown?.title == "Bench")
    }

    @Test func anEndAlreadyPassedIsNotShownButStillReplaces() {
        controller.start(endEpochMs: 1_090_000, title: "Squat", text: "")
        controller.start(endEpochMs: Double(clock.now), title: "Bench", text: "")
        controller.start(endEpochMs: 999_000, title: "Row", text: "")
        #expect(sink.shown == nil)
        #expect(sink.calls == ["cancel", "show Squat 1090000", "cancel", "cancel"])
    }

    @Test func theBarStartsWhereTheRestBegan() {
        controller.since(startEpochMs: 970_000)
        controller.start(endEpochMs: 1_090_000, title: "Squat", text: "")
        #expect(sink.shown?.startEpochMs == 970_000)
        // Used once: without it the next rest begins now.
        controller.start(endEpochMs: 1_120_000, title: "Bench", text: "")
        #expect(sink.shown?.startEpochMs == 1_000_000)
    }

    @Test func aStartThatCannotBeIsNow() {
        for told in [Double.nan, .infinity, -1, 1_050_000, 1_090_000, 1e300] {
            controller.since(startEpochMs: told)
            controller.start(endEpochMs: 1_090_000, title: "Squat", text: "")
            #expect(sink.shown?.startEpochMs == 1_000_000)
        }
        controller.since(startEpochMs: 970_000)
        controller.stop()
        controller.start(endEpochMs: 1_090_000, title: "Squat", text: "")
        #expect(sink.shown?.startEpochMs == 1_000_000)
    }

    @Test func aNumberThatIsNotATimeIsIgnored() {
        controller.start(endEpochMs: .nan, title: "Squat", text: "")
        controller.start(endEpochMs: .infinity, title: "Squat", text: "")
        controller.start(endEpochMs: 1e300, title: "Squat", text: "")
        #expect(sink.shown == nil)
    }
}
