// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

@MainActor
struct TreadmillRecordingTests {
    private let time = treadmillTime()
    private let store = CardioFileStore(folder: temporaryFolder())
    private let link: FakeLink
    private final class Count { var services = 0 }
    private let count = Count()

    init() { link = FakeLink(time) }

    private func recording() -> TreadmillRecording {
        TreadmillRecording(scheduler: time, store: store, onRecordingStarted: { [count] in count.services += 1 })
    }

    private func started() -> TreadmillRecording {
        let recording = recording()
        recording.connect(link)
        recording.start("Treadmill")
        return recording
    }

    private func send(_ distance: Int) { link.send(MachineData(speedMps: 2.0, totalDistanceM: distance)) }

    @Test func stopKeepsTheSessionUntilTheUserSavesIt() throws {
        let recording = started()
        send(0)
        time.advance(10_000)
        send(20)
        time.advance(5_000)
        recording.stop()

        let finished = try #require(recording.state.finished)
        #expect(finished.summary.durationS == 15)
        #expect(finished.summary.distanceM == 20.0)
        #expect(recording.state.phase == .connected)
        #expect(count.services == 1)
        #expect(store.sessions().isEmpty)
        // A new process still offers it.
        #expect(self.recording().state.finished != nil)

        recording.save()
        #expect(recording.state.finished == nil)
        #expect(store.sessions().map(\.header.id) == [finished.id])
    }

    @Test func discardRemovesTheSession() {
        let recording = started()
        send(0)
        recording.stop()
        recording.discard()

        #expect(recording.state.finished == nil)
        #expect(store.draft() == nil)
        #expect(store.sessions().isEmpty)
    }

    @Test func aSessionWithoutAnyReadingIsNotKept() {
        let recording = started()
        recording.stop()

        #expect(recording.state.finished == nil)
        #expect(recording.state.notice == .nothingRecorded)
    }

    @Test func aDroppedLinkIsConnectedAgainAndTheSessionGoesOn() {
        let recording = started()
        send(0)
        link.drop()
        #expect(recording.state.reconnecting)
        time.advance(TreadmillRecording.retryMs + 1)
        #expect(!recording.state.reconnecting)
        send(100)
        time.advance(TreadmillRecording.reconnectLimitMs)

        #expect(recording.state.phase == .recording)
        #expect(recording.state.live.distanceM == 100.0)
    }

    @Test func afterTwoMinutesWithoutALinkTheSessionEndsAtTheLastReading() {
        let recording = started()
        time.advance(20_000)
        send(0)
        link.reachable = false
        link.drop()
        time.advance(TreadmillRecording.reconnectLimitMs - 1)
        #expect(recording.state.phase == .recording)
        time.advance(2)

        #expect(recording.state.phase == .idle)
        #expect(recording.state.notice == .linkLost)
        #expect(recording.state.finished?.summary.durationS == 20)
        let opens = link.opens
        time.advance(60_000)
        #expect(link.opens == opens)
    }

    @Test func aConnectionAttemptThatTimesOutIsTriedAgain() {
        let recording = started()
        send(0)
        link.timeouts = 1
        link.drop()
        time.advance(3 * TreadmillRecording.retryMs)

        #expect(recording.state.phase == .recording)
        #expect(!recording.state.reconnecting)
    }

    @Test func aFailedFirstConnectionIsReported() {
        link.reachable = false
        let recording = recording()
        recording.connect(link)

        #expect(recording.state.phase == .idle)
        #expect(recording.state.notice == .connectionFailed)
    }

    @Test func callbacksOfAClosedLinkAreNotHeard() throws {
        let recording = recording()
        recording.connect(link)
        let old = try #require(link.past.first)
        recording.disconnect()
        let next = FakeLink(time)
        recording.connect(next)
        recording.start("Treadmill")

        old.data(MachineData(speedMps: 9.0, totalDistanceM: 500))
        old.closed(false)
        old.connected()

        #expect(recording.state.phase == .recording)
        #expect(!recording.state.reconnecting)
        #expect(recording.state.live.speedMps == nil)
    }

    @Test func callbacksOfAnAttemptThatDroppedAreNotHeard() throws {
        let recording = started()
        send(0)
        let old = try #require(link.past.first)
        link.drop()
        old.data(MachineData(speedMps: 9.0))
        old.connected()
        #expect(recording.state.reconnecting)
        #expect(recording.state.live.speedMps == nil)
        time.advance(TreadmillRecording.retryMs)
        old.closed(false)
        #expect(!recording.state.reconnecting)
    }

    @Test func leavingTheScreenWithoutASessionStopsEveryTimer() {
        let recording = recording()
        link.reachable = false
        recording.connect(link)
        time.advance(60_000)
        #expect(link.opens == 1)
        #expect(recording.state.phase == .idle)
    }

    @Test func whileRecordingACrashDraftIsWrittenEvery30Seconds() {
        let recording = started()
        send(0)
        time.advance(29_000)
        #expect(self.recording().state.finished == nil)
        send(58)
        time.advance(1_000)
        time.advance(10_000)
        send(80)

        #expect(recording.state.phase == .recording)

        // The app was closed: the next one offers what was written.
        let next = self.recording()
        #expect(next.state.finished?.summary.durationS == 29)
        #expect(next.state.finished?.summary.distanceM == 58.0)
        next.save()
        #expect(store.sessions().count == 1)
        #expect(self.recording().state.finished == nil)
    }

    @Test func aNormalEndReplacesTheCrashDraft() {
        let recording = started()
        send(0)
        time.advance(40_000)
        send(80)
        recording.stop()
        recording.save()

        let next = self.recording()
        #expect(next.state.finished == nil)
        #expect(store.sessions().map(\.header.summary.durationS) == [40])
    }

    @Test func discardRemovesTheCrashDraftToo() {
        let recording = started()
        send(0)
        time.advance(31_000)
        recording.stop()
        recording.discard()

        #expect(self.recording().state.finished == nil)
    }

    @Test func aDiscardedCrashDraftDoesNotComeBack() {
        let recording = started()
        send(0)
        time.advance(31_000)
        let next = self.recording()
        #expect(next.state.finished != nil)
        next.discard()

        #expect(recording.state.phase == .recording)
        #expect(self.recording().state.finished == nil)
    }

    @Test func aSessionThatCannotBeWrittenAtItsEndStaysInTheCrashDraft() throws {
        let folder = temporaryFolder()
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        // A file where the drafts should go: they cannot be written.
        let blocked = folder.appendingPathComponent("drafts")
        try Data().write(to: blocked)
        let store = CardioFileStore(folder: folder)
        let recording = TreadmillRecording(scheduler: time, store: store)
        recording.connect(link)
        recording.start("Treadmill")
        send(0)
        time.advance(31_000)
        recording.stop()
        #expect(recording.state.notice == .notSaved)

        try FileManager.default.removeItem(at: blocked)
        #expect(TreadmillRecording(scheduler: time, store: store).state.finished != nil)
    }

    @Test func theLogSaysWhatHappens() {
        final class Log: EventLogging {
            var types: [String] = []
            func event(_ type: String, _ fields: [(String, LogValue)]) { types.append(type) }
        }
        let log = Log()
        let recording = TreadmillRecording(scheduler: time, store: store, testLog: { log })
        recording.connect(link)
        time.advance(1_000)

        let states = Array(repeating: "treadmill_state", count: 3)
        #expect(log.types == states + ["treadmill_machine", "machine", "treadmill"])
    }
}
