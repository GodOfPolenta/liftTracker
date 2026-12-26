// SPDX-License-Identifier: AGPL-3.0-or-later
import Testing
@testable import LiftTrackerCore

private let started = "treadmill.started"
private let stopped = "treadmill.stopped"

/// The events of the belt for home automations (docs/automations.md).
@MainActor
struct TreadmillEventsTests {
    @MainActor
    private final class Rig {
        let time = treadmillTime()
        let link: FakeLink
        var events: [String] = []
        var speed: Double? = 0.0

        init() { link = FakeLink(time, control: FakeControl(time)) }

        func connected() -> TreadmillRecording {
            let recording = TreadmillRecording(
                scheduler: time, store: CardioFileStore(folder: temporaryFolder()),
                outputs: TreadmillOutputs(onEvent: { [weak self] in self?.events.append($0) }))
            recording.connect(link)
            return recording
        }

        /// One notification a second, unless `speed` is nil, then the tick of that second.
        func run(_ seconds: Int) {
            for _ in 0..<seconds {
                if let speed { link.send(TreadmillData(speedMps: speed, totalDistanceM: 0)) }
                time.advance(1_000)
            }
        }

        /// A session, with the belt moving.
        func recording() -> TreadmillRecording {
            let recording = connected()
            speed = 2.0
            run(20)
            #expect(recording.state.phase == .recording)
            return recording
        }
    }

    private let rig = Rig()

    @Test func startedIsSentOnceAsSoonAsTheBeltMoves() {
        let recording = rig.connected()
        rig.run(5)
        #expect(rig.events.isEmpty)
        rig.speed = 2.0
        rig.run(1)
        #expect(rig.events == [started])
        rig.run(20)
        #expect(rig.events == [started])
        recording.disconnect()
    }

    @Test func aShortStopWithinASessionSendsNothing() {
        let recording = rig.recording()
        rig.speed = 0.0
        rig.run(60)
        rig.speed = 2.0
        rig.run(10)
        #expect(rig.events == [started])
        recording.disconnect()
    }

    @Test(arguments: [false, true])
    func afterOnePressStoppedWaitsForTheBeltToBeStill(leftScreen: Bool) {
        let recording = rig.recording()
        if leftScreen { recording.disconnect() }
        recording.endNow()
        rig.run(5)
        #expect(rig.events == [started])
        rig.speed = 0.0
        rig.run(1)
        #expect(rig.events == [started, stopped])
        #expect(recording.state.phase == (leftScreen ? .idle : .connected))
        rig.run(10)
        #expect(rig.events == [started, stopped])
    }

    @Test func onePressWithAStillBeltSendsStoppedAtOnceWithTheScreenLeft() {
        let recording = rig.recording()
        rig.speed = 0.0
        rig.run(3)
        recording.disconnect()
        recording.endNow()
        #expect(recording.state.phase == .idle)
        #expect(rig.events == [started, stopped])
    }

    @Test func theAutomaticEndWithTheScreenLeftSendsStopped() {
        let recording = rig.recording()
        recording.disconnect()
        rig.speed = 0.0
        rig.run(179)
        #expect(rig.events == [started])
        rig.run(5)
        #expect(recording.state.phase == .idle)
        #expect(rig.events == [started, stopped])
    }

    @Test func endingOnlyTheRecordingSendsStoppedWhenTheBeltIsStillLater() {
        let recording = rig.recording()
        recording.stop()
        rig.run(10)
        #expect(rig.events == [started])
        rig.speed = 0.0
        rig.run(1)
        #expect(rig.events == [started, stopped])
    }

    @Test func aLinkLostDuringASessionAndNeverBackSendsNoStopped() {
        let recording = rig.recording()
        rig.speed = 0.0
        rig.run(3)
        rig.link.reachable = false
        rig.link.drop()
        rig.speed = nil
        rig.run(130)
        #expect(recording.state.phase == .idle)
        #expect(rig.events == [started])
    }

    @Test func endingWithoutALinkSendsNoStopped() {
        let recording = rig.recording()
        rig.speed = 0.0
        rig.run(3)
        rig.link.reachable = false
        rig.link.drop()
        rig.run(1)
        recording.stop()
        #expect(rig.events == [started])
    }

    @Test func aLinkBackWithinTheSessionGoesOnWhereItWas() {
        let recording = rig.recording()
        rig.link.drop()
        rig.speed = nil
        rig.run(10)
        rig.speed = 0.0
        rig.run(2)
        #expect(rig.events == [started])
        recording.stop()
        #expect(rig.events == [started, stopped])
    }

    @Test func aSpeedTooOldIsNotTakenForAStillBelt() {
        let recording = rig.recording()
        rig.speed = 0.0
        rig.run(3)
        rig.speed = nil
        rig.run(10)
        recording.stop()
        #expect(rig.events == [started])
    }

    @Test func aSecondWalkOnTheSameConnectionSendsStartedAgain() {
        let recording = rig.recording()
        recording.endNow()
        rig.speed = 0.0
        rig.run(2)
        rig.speed = 2.0
        rig.run(5)
        #expect(rig.events == [started, stopped, started])
        recording.disconnect()
    }
}
