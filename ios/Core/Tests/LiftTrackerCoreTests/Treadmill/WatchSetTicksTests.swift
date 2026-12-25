// SPDX-License-Identifier: AGPL-3.0-or-later
import Testing
@testable import LiftTrackerCore

/// The rules of which events count, as the tests of the other app have them. A set that counted
/// shows as the end of the recording waiting.
@MainActor
struct WatchSetTicksTests {
    private let time = treadmillTime()
    private let recording: TreadmillRecording
    private let ticks: WatchSetTicks
    private let link: FakeLink

    init() {
        let control = FakeControl(time)
        link = FakeLink(time, control: control)
        recording = TreadmillRecording(scheduler: time, store: CardioFileStore(folder: temporaryFolder()))
        ticks = WatchSetTicks(recording: recording, scheduler: time)
        recording.connect(link)
        recording.openForSet(SetRef(workoutId: workoutId, setId: setId))
        recording.start("Treadmill")
    }

    private func event(_ seq: Int, _ type: String, agoMs: Int64, more: String = "") -> String {
        "{\"seq\":\(seq),\"workout\":\"\(workoutId)\",\"set\":\"\(setId)\",\"type\":\"\(type)\","
            + "\"at_ms\":\(time.nowMs - agoMs)\(more)}"
    }

    private func message(_ rows: String...) -> String { "{\"events\":[\(rows.joined(separator: ","))]}" }

    @Test func eventsAreReadInOrderAndOnlyOnce() {
        let done = event(1, "done", agoMs: 2_000)
        let both = message(done, event(2, "undo", agoMs: 0))
        ticks.receive(both)
        #expect(!recording.state.ending)
        ticks.receive(both)
        ticks.receive(message(done))
        #expect(!recording.state.ending)
    }

    @Test func aDoneCountsOnlyWhenRecentWithSomeSkewOfTheClocks() {
        ticks.receive(message(event(1, "done", agoMs: 30_001)))
        ticks.receive(message(event(2, "done", agoMs: -30_001)))
        #expect(!recording.state.ending)
        ticks.receive(message(event(3, "done", agoMs: 30_000)))
        #expect(recording.state.ending)
        recording.setUndone(SetRef(workoutId: workoutId, setId: setId))
        ticks.receive(message(event(4, "done", agoMs: -30_000)))
        #expect(recording.state.ending)
    }

    @Test func aStartTicksNothingAndTheRestOfItsMessageIsRead() {
        let start = event(1, "start", agoMs: -5_000)
        ticks.receive(message(start))
        #expect(!recording.state.ending)
        let timed = event(2, "done", agoMs: 1_000, more: ",\"duration_s\":30")
        ticks.receive(message(start, timed))
        #expect(recording.state.ending)
        recording.setUndone(SetRef(workoutId: workoutId, setId: setId))
        // The same done written without its duration is the same one.
        ticks.receive(message(start, event(2, "done", agoMs: 1_000)))
        #expect(!recording.state.ending)
    }

    @Test func aMalformedMessageGivesNothingAndIsReadWholeOrNotAtAll() {
        let done = event(1, "done", agoMs: 1_000)
        ticks.receive(message(done, "{\"seq\":2}"))
        ticks.receive("not json")
        ticks.receive("[1]")
        #expect(!recording.state.ending)
        ticks.receive(message(done))
        #expect(recording.state.ending)
    }
}
