// SPDX-License-Identifier: AGPL-3.0-or-later
import Testing
@testable import LiftTrackerCore

private let set = SetRef(workoutId: workoutId, setId: setId)
private let other = SetRef(workoutId: workoutId, setId: otherSetId)

@MainActor
private final class Warnings: BeltWarningSink {
    var warnings = 0
    var cleared = 0

    func warn() { warnings += 1 }
    var expected: [Int64] = []
    func expect(inMs ms: Int64) { expected.append(ms) }
    func clear() { cleared += 1 }
}

@MainActor
private final class OnePressRig {
    let time = treadmillTime()
    let store = CardioFileStore(folder: temporaryFolder())
    let control: FakeControl
    let link: FakeLink
    let handoff = TreadmillHandoff(MemoryKeyValues())
    let belt = Warnings()
    var saved: [Bool] = []
    /// How often another recorded set was told.
    var told = 0
    var speed: Double? = 0.0
    var metres = 0

    init() {
        control = FakeControl(time)
        link = FakeLink(time, control: control)
    }

    func connected() -> TreadmillRecording {
        let recording = TreadmillRecording(
            scheduler: time, store: store, handoff: handoff,
            outputs: TreadmillOutputs(
                belt: belt,
                onSaved: { [weak self] in self?.saved.append($0) },
                onRecordedSet: { [weak self] in self?.told += 1 })
        )
        recording.connect(link)
        return recording
    }

    /// One notification a second, unless `speed` is nil, then the tick of that second.
    func run(_ seconds: Int) {
        for _ in 0..<seconds {
            if let speed {
                metres += Int(speed)
                link.send(MachineData(speedMps: speed, totalDistanceM: metres))
            }
            time.advance(1_000)
        }
    }

    /// A session of the set, with the belt moving.
    func recording() -> TreadmillRecording {
        let recording = connected()
        recording.openForSet(set)
        speed = 2.0
        run(20)
        #expect(recording.state.phase == .recording)
        return recording
    }

    func still() -> TreadmillRecording {
        let recording = connected()
        recording.openForSet(set)
        speed = 0.0
        run(2)
        return recording
    }

    func session() throws -> CardioHeader {
        #expect(store.sessions().count == 1)
        return try #require(store.sessions().first).header
    }
}

/// One press to start and one press to end (docs/treadmill.md).
@MainActor
struct TreadmillOnePressTests {
    private let rig = OnePressRig()

    @Test func onePressSavesFillsTheSetAndStopsTheBelt() {
        let recording = rig.recording()
        var filled = 0
        recording.onFilledSet = { filled += 1 }
        recording.endNow()

        #expect(rig.control.stops == 1)
        #expect(recording.state.finished == nil)
        #expect(rig.saved == [true])
        #expect(filled == 1)
        #expect(rig.handoff.result.contains("\"set\":\"\(setId)\""))
        #expect(recording.state.stoppingBelt)
        rig.speed = 0.0
        rig.run(1)
        #expect(!recording.state.stoppingBelt)
        rig.run(30)
        #expect(rig.belt.warnings == 0)
    }

    @Test func theRecordedSetIsToldAtTheStartAndOnceWhenOnePressSavesIt() {
        let recording = rig.recording()
        #expect(rig.told == 1)
        recording.openForSet(set)
        #expect(rig.told == 1)
        recording.endNow()
        #expect(recording.recordedSet() == nil)
        #expect(rig.told == 2)
    }

    @Test func anyOtherSetNeverTouchesTheBelt() {
        let recording = rig.recording()
        recording.setDone(other)
        rig.run(10)

        #expect(recording.state.phase == .recording)
        #expect(!recording.state.ending)
        #expect(rig.control.stops == 0)
    }

    @Test func aSessionOfNoSetIgnoresEveryTick() {
        let recording = rig.connected()
        rig.speed = 2.0
        rig.run(10)
        #expect(recording.recordedSet() == nil)
        recording.setDone(set)
        rig.run(10)
        #expect(rig.control.stops == 0)
    }

    @Test func aTickEndsEverythingAfter5SecondsCutAtTheTick() throws {
        let recording = rig.recording()
        let tickedMs = rig.time.elapsedMs
        recording.setDone(set)
        #expect(recording.state.ending)
        rig.run(3)
        // Repeated: the timer goes on.
        recording.setDone(set)
        #expect(rig.control.stops == 0)
        #expect(recording.recordedSet() == set)
        rig.run(3)

        #expect(rig.control.stops == 1)
        #expect(try rig.session().endedAtMs == trainingStartMs + tickedMs)
        #expect(recordedSetJson(set) == "{\"workout\":\"\(workoutId)\",\"set\":\"\(setId)\"}")
        #expect(recordedSetJson(set, startedAtMs: 5).hasSuffix(#"","started_ms":5}"#))
        #expect(recordedSetJson(recording.recordedSet()) == "")
    }

    @Test func untickedWithin5SecondsTheSessionGoesOnWithoutATrace() {
        let recording = rig.recording()
        recording.setDone(set)
        rig.run(3)
        recording.setUndone(other)
        #expect(recording.state.ending)
        recording.setUndone(set)
        rig.run(10)

        #expect(!recording.state.ending)
        #expect(recording.state.phase == .recording)
        #expect(rig.control.stops == 0)
        #expect(rig.store.sessions().isEmpty)
    }

    @Test func aSessionThatEndsAnotherWayDropsTheWaitingTick() {
        let recording = rig.recording()
        recording.setDone(set)
        recording.stop()
        rig.run(10)

        #expect(!recording.state.ending)
        #expect(recording.state.finished != nil)
        #expect(rig.control.stops == 0)
    }

    @Test func ticksOfTheWatchLateAndRepeatedOnesIncluded() throws {
        let recording = rig.recording()
        let ticks = WatchSetTicks(recording: recording, scheduler: rig.time)
        func now() -> Int64 { rig.time.nowMs }

        ticks.receive(events(done(1, at: now() - 31_000)))
        rig.run(10)
        #expect(rig.control.stops == 0)

        let first = done(5, at: now())
        ticks.receive(events(first))
        rig.run(2)
        let undone = events(first, undo(6, at: now()))
        ticks.receive(undone)
        ticks.receive(events(first))
        ticks.receive(undone)
        rig.run(10)
        #expect(recording.state.phase == .recording)
        #expect(rig.control.stops == 0)

        let pressedMs = rig.time.elapsedMs - 2_000
        ticks.receive(events(done(7, at: now() - 2_000)))
        rig.run(6)
        #expect(rig.control.stops == 1)
        #expect(try rig.session().endedAtMs == trainingStartMs + pressedMs)
    }

    @Test func aBeltSeenStillIsSentNothing() {
        let recording = rig.recording()
        rig.speed = 0.0
        rig.run(3)
        recording.endNow()
        rig.run(20)

        #expect(rig.control.stops == 0)
        #expect(!recording.state.stoppingBelt)
        #expect(rig.belt.warnings == 0)
        #expect(rig.store.sessions().count == 1)
    }

    @Test func aRefusedStopWarnsAtOnceAndTheSessionIsSaved() {
        let recording = rig.recording()
        rig.control.accepts = false
        recording.endNow()

        #expect(rig.belt.warnings == 1)
        #expect(recording.state.notice == .stopFailed)
        #expect(rig.store.sessions().count == 1)
    }

    @Test func theWarningIsExpectedWithTheStopAndTakenBackWhenTheBeltStandsStill() {
        let recording = rig.recording()
        recording.endNow()
        #expect(rig.belt.expected == [BeltStopper.expectedWarningMs])
        #expect(rig.belt.cleared == 0)
        rig.speed = 0.0
        rig.run(1)
        #expect(rig.belt.cleared == 1)
        #expect(rig.belt.warnings == 0)
    }

    @Test func noAnswerWarns() {
        let recording = rig.recording()
        rig.control.answers = false
        recording.endNow()
        rig.run(6)

        #expect(rig.belt.warnings == 1)
        #expect(recording.state.notice == .stopFailed)
    }

    @Test func aBeltStillMovingAfter15SecondsWarnsAndSeenStillItIsTakenBack() {
        let recording = rig.recording()
        recording.endNow()
        rig.run(14)
        #expect(rig.belt.warnings == 0)
        rig.run(2)
        #expect(rig.belt.warnings == 1)
        #expect(recording.state.notice == .stopFailed)
        #expect(recording.state.phase == .connected)

        rig.speed = 0.0
        rig.run(1)
        #expect(rig.belt.cleared == 1)
        #expect(recording.state.notice == nil)
    }

    @Test func withoutAFreshSpeedAfterTheStopItWarns() {
        let recording = rig.recording()
        recording.endNow()
        rig.speed = nil
        rig.run(16)

        #expect(rig.belt.warnings == 1)
    }

    @Test func withoutALinkItWarnsAtOnceAndEndsAtThePress() throws {
        let recording = rig.recording()
        rig.link.reachable = false
        rig.link.drop()
        rig.speed = nil
        rig.run(2)
        let pressedMs = rig.time.elapsedMs
        recording.endNow()

        #expect(rig.belt.warnings == 1)
        #expect(rig.control.stops == 0)
        #expect(try rig.session().endedAtMs == trainingStartMs + pressedMs)
        #expect(recording.state.phase == .idle)
        #expect(recording.state.notice == .stopFailed)
    }

    @Test func theLinkIsKeptUntilTheStopIsCheckedWithTheScreenLeft() {
        let recording = rig.recording()
        recording.disconnect()
        recording.endNow()
        rig.run(5)
        #expect(recording.state.phase == .connected)
        #expect(recording.state.stoppingBelt)
        rig.speed = 0.0
        rig.run(1)

        #expect(recording.state.phase == .idle)
        #expect(rig.belt.warnings == 0)
    }

    @Test func comingBackDuringTheCheckKeepsTheLinkLeavingAgainDropsItAfter() {
        let recording = rig.recording()
        recording.disconnect()
        recording.endNow()
        recording.entered()
        rig.run(16)
        #expect(recording.state.phase == .connected)

        rig.speed = 0.0
        rig.run(2)
        rig.speed = 2.0
        rig.run(5)
        recording.endNow()
        recording.disconnect()
        rig.run(16)
        #expect(recording.state.phase == .idle)
        #expect(recording.state.notice == .stopFailed)
    }

    @Test func aLinkLostDuringTheCheckWarns() {
        let recording = rig.recording()
        recording.endNow()
        rig.run(2)
        rig.link.drop()

        #expect(rig.belt.warnings == 1)
        #expect(!recording.state.stoppingBelt)
        #expect(recording.state.notice == .stopFailed)
    }

    @Test func aSlowingBeltStartsNoNewSession() {
        let recording = rig.recording()
        recording.endNow()
        rig.run(12)
        recording.start("Treadmill")
        #expect(recording.state.phase == .connected)
        rig.run(10)
        #expect(recording.state.phase == .connected)
        rig.speed = 0.0
        rig.run(2)
        rig.speed = 2.0
        rig.run(5)
        #expect(recording.state.phase == .recording)
    }

    @Test func theStartIsSentAfterTheCountdownAndTheSessionBeginsWithTheBelt() {
        let recording = rig.still()
        recording.startBelt("Treadmill")
        #expect(recording.state.startCountdown == 5)
        rig.run(4)
        #expect(rig.control.starts == 0)
        rig.run(2)
        #expect(rig.control.starts == 1)
        #expect(recording.state.startCountdown == nil)
        rig.speed = 1.0
        rig.run(5)

        #expect(recording.state.phase == .recording)
        #expect(recording.recordedSet() == set)
        rig.run(20)
        #expect(recording.state.notice == nil)
    }

    private func cancelled(_ cancel: (TreadmillRecording) -> Void) {
        let recording = rig.still()
        recording.startBelt("Treadmill")
        rig.run(3)
        cancel(recording)
        rig.run(30)

        #expect(rig.control.starts == 0)
        #expect(recording.state.startCountdown == nil)
    }

    @Test func cancelSendsNothing() { cancelled { $0.cancelStart() } }

    @Test func leavingTheScreenSendsNothing() { cancelled { $0.disconnect() } }

    @Test func aLostLinkSendsNothing() { cancelled { _ in rig.link.drop() } }

    @Test func aBeltThatStartsMovingSendsNothing() {
        cancelled { _ in
            rig.speed = 1.0
            rig.run(1)
            rig.speed = 0.0
        }
    }

    @Test func stoppingTheBeltDuringTheCountdownSendsNoStart() { cancelled { $0.stopBelt() } }

    @Test func nothingIsSentForABeltThatIsMovingOrASessionWaiting() {
        let recording = rig.connected()
        recording.startBelt("Treadmill")
        rig.speed = 2.0
        rig.run(1)
        recording.startBelt("Treadmill")
        #expect(recording.state.startCountdown == nil)
        rig.run(10)
        recording.stop()
        rig.speed = 0.0
        rig.run(2)
        recording.startBelt("Treadmill")
        rig.run(10)

        #expect(rig.control.starts == 0)
    }

    @Test func aBeltStartedJustBeforeLeavingTheScreenIsRecorded() {
        let recording = rig.still()
        recording.startBelt("Treadmill")
        rig.run(6)
        recording.disconnect()
        rig.speed = 1.0
        rig.run(5)

        #expect(recording.state.phase == .recording)
        #expect(recording.recordedSet() == set)
    }

    @Test func theLinkIsDroppedWhenTheBeltNeverMovesAfterLeavingTheScreen() {
        let recording = rig.still()
        recording.startBelt("Treadmill")
        rig.run(6)
        recording.disconnect()
        rig.run(10)
        #expect(recording.state.phase == .connected)
        rig.run(8)
        #expect(recording.state.phase == .idle)
    }

    @Test func aRefusedStartSaysSo() {
        let recording = rig.still()
        rig.control.accepts = false
        recording.startBelt("Treadmill")
        rig.run(6)

        #expect(recording.state.notice == .startFailed)
        // From the console the recording still begins by itself.
        rig.speed = 1.0
        rig.run(5)
        #expect(recording.state.phase == .recording)
        #expect(recording.state.notice == nil)
    }

    @Test func anUnansweredStartAndABeltThatDoesNotMoveSaySo() {
        let recording = rig.still()
        rig.control.answers = false
        recording.startBelt("Treadmill")
        rig.run(11)
        #expect(recording.state.notice == .startFailed)

        rig.control.answers = true
        recording.startBelt("Treadmill")
        rig.run(19)
        #expect(recording.state.notice == nil)
        rig.run(3)
        #expect(recording.state.notice == .startFailed)
    }

    private func done(_ seq: Int, at: Int64) -> String { event(seq, "done", at, #","load":null,"reps":null"#) }

    private func undo(_ seq: Int, at: Int64) -> String { event(seq, "undo", at, "") }

    private func event(_ seq: Int, _ type: String, _ at: Int64, _ more: String) -> String {
        "{\"seq\":\(seq),\"workout\":\"\(workoutId)\",\"set\":\"\(setId)\",\"type\":\"\(type)\"\(more),\"at_ms\":\(at)}"
    }

    private func events(_ rows: String...) -> String {
        "{\"schema\":\"lifttracker.watch.events/1\",\"watch\":\"w\",\"events\":[\(rows.joined(separator: ","))]}"
    }
}
