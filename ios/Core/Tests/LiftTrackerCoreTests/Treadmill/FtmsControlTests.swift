// SPDX-License-Identifier: AGPL-3.0-or-later
import Testing
@testable import LiftTrackerCore

@MainActor
private final class Port: ControlPointPort {
    /// Opcodes written.
    var written: [UInt8] = []
    /// Result per opcode; no answer for a missing one.
    var answers: [UInt8: ControlPointResult] = [
        ControlPoint.opRequestControl: .success,
        ControlPoint.opSetTargetInclination: .success,
        ControlPoint.opStopOrPause: .success,
    ]
    var broken = false
    weak var client: FtmsControlClient?

    func write(_ bytes: [UInt8], failed: @escaping @MainActor () -> Void) {
        written.append(bytes[0])
        if broken {
            failed()
        } else if let result = answers[bytes[0]] {
            answer(bytes[0], result)
        }
    }

    func answer(_ op: UInt8, _ result: ControlPointResult) {
        client?.received([ControlPoint.opResponse, op, UInt8(result.code)])
    }
}

@MainActor
private final class Results {
    var all: [Bool] = []

    var add: @MainActor (Bool) -> Void { { self.all.append($0) } }
}

@MainActor
struct FtmsControlTests {
    private let time = treadmillTime()
    private let port = Port()
    private let control: FtmsControlClient
    private let results = Results()

    init() {
        control = FtmsControlClient(inclinationRange: nil, port: port, scheduler: time)
        port.client = control
    }

    @Test func controlIsRequestedOnceWhenFirstNeeded() {
        #expect(port.written.isEmpty)
        control.setIncline(2, completion: results.add)
        control.setIncline(3, completion: results.add)
        #expect(results.all == [true, true])
        #expect(port.written == [0, 3, 3])
    }

    @Test func withoutControlNothingElseIsSent() {
        port.answers[ControlPoint.opRequestControl] = .operationFailed
        control.setIncline(2, completion: results.add)
        #expect(results.all == [false])
        #expect(port.written == [0])
    }

    @Test func noAnswerWithin5SecondsIsAFailure() {
        port.answers[ControlPoint.opSetTargetInclination] = nil
        control.setIncline(2, completion: results.add)
        time.advance(FtmsControlClient.timeoutMs - 1)
        #expect(results.all.isEmpty)
        time.advance(1)
        #expect(results.all == [false])
    }

    @Test func controlLostIsRequestedAgain() {
        port.answers[ControlPoint.opSetTargetInclination] = .controlNotPermitted
        control.setIncline(2, completion: results.add)
        port.answers[ControlPoint.opSetTargetInclination] = .success
        control.setIncline(2, completion: results.add)
        #expect(results.all == [false, true])
        #expect(port.written == [0, 3, 0, 3])
    }

    @Test func stopDoesNotWaitBehindAnUnansweredIncline() {
        port.answers[ControlPoint.opSetTargetInclination] = nil
        let incline = Results()
        control.setIncline(2, completion: incline.add)
        control.stopBelt(completion: results.add)
        #expect(results.all == [true])
        #expect(port.written == [0, 3, 8])
        time.advance(FtmsControlClient.timeoutMs + 1)
        #expect(incline.all == [false])
    }

    @Test func startAsksForControlAndIsSent() {
        port.answers[ControlPoint.opStartOrResume] = .success
        control.startBelt(completion: results.add)
        #expect(results.all == [true])
        #expect(port.written == [0, 7])
    }

    @Test func aStartRefusedBecauseControlWasLostIsSentOnceMore() {
        port.answers[ControlPoint.opStartOrResume] = .controlNotPermitted
        control.startBelt(completion: results.add)
        #expect(results.all == [false])
        #expect(port.written == [0, 7, 0, 7])
    }

    @Test func aStartCancelledWhileControlIsAskedForIsNeverWritten() {
        port.answers[ControlPoint.opRequestControl] = nil
        let start = control.startBelt(completion: results.add)
        start.cancel()
        port.answer(ControlPoint.opRequestControl, .success)
        time.advance(60_000)
        #expect(port.written == [0])
        #expect(results.all.isEmpty)
    }

    @Test func aCancelledInclineLetsTheNextOneGo() {
        port.answers[ControlPoint.opSetTargetInclination] = nil
        let first = control.setIncline(2, completion: results.add)
        control.setIncline(3, completion: results.add)
        #expect(port.written == [0, 3])
        first.cancel()
        #expect(port.written == [0, 3, 3])
        time.advance(60_000)
        #expect(results.all == [false])
    }

    @Test func aWaitingInclineCanBeCancelledBeforeItIsWritten() {
        port.answers[ControlPoint.opSetTargetInclination] = nil
        control.setIncline(2, completion: results.add)
        control.setIncline(3, completion: results.add).cancel()
        time.advance(60_000)
        #expect(port.written == [0, 3])
        #expect(results.all == [false])
    }

    @Test func aFailedWriteIsAFailureAtOnce() {
        port.broken = true
        control.setIncline(2, completion: results.add)
        #expect(results.all == [false])
    }

    @Test func aClosedConnectionFailsWhatWaitsAndWritesNothingMore() {
        port.answers = [:]
        control.stopBelt(completion: results.add)
        control.setIncline(2, completion: results.add)
        control.setIncline(3, completion: results.add)
        control.invalidate()
        #expect(results.all.isEmpty)
        time.advance(0)
        port.answer(ControlPoint.opRequestControl, .success)
        time.advance(60_000)
        control.startBelt(completion: results.add)
        time.advance(60_000)
        #expect(results.all == [false, false, false, false])
        #expect(port.written == [0, 0])
    }
}

/// The recording with the real client: what was called off is not written when the answer to the
/// request for control comes later.
@MainActor
struct TreadmillCommandSafetyTests {
    private let time = treadmillTime()
    private let port = Port()
    private let control: FtmsControlClient
    private let link: FakeLink
    private let recording: TreadmillRecording

    init() {
        control = FtmsControlClient(
            inclinationRange: InclinationRange(minPercent: 0, maxPercent: 15, incrementPercent: 0.5),
            port: port, scheduler: time
        )
        port.client = control
        port.answers[ControlPoint.opRequestControl] = nil
        port.answers[ControlPoint.opStartOrResume] = .success
        link = FakeLink(time, control: control)
        recording = TreadmillRecording(scheduler: time, store: CardioFileStore(folder: temporaryFolder()))
        recording.connect(link)
    }

    private func run(_ seconds: Int, speed: Double) {
        for _ in 0..<seconds {
            link.send(TreadmillData(speedMps: speed, inclinationPercent: 12, heartRateBpm: 130))
            time.advance(1_000)
        }
    }

    private func askForStart() {
        run(2, speed: 0)
        recording.startBelt("Treadmill")
        run(6, speed: 0)
        #expect(port.written == [ControlPoint.opRequestControl])
    }

    private func grant() {
        port.answer(ControlPoint.opRequestControl, .success)
        run(30, speed: 0)
    }

    @Test func aLinkLostBeforeControlIsGrantedSendsNoStart() {
        askForStart()
        link.drop()
        grant()
        #expect(!port.written.contains(ControlPoint.opStartOrResume))
    }

    @Test func aBeltStartedFromTheConsoleMeanwhileSendsNoStart() {
        askForStart()
        run(1, speed: 1)
        port.answer(ControlPoint.opRequestControl, .success)
        #expect(!port.written.contains(ControlPoint.opStartOrResume))
    }

    @Test func stopPressedBeforeControlIsGrantedSendsTheStopAndNoStart() {
        askForStart()
        recording.stopBelt()
        grant()
        #expect(!port.written.contains(ControlPoint.opStartOrResume))
        #expect(port.written.filter { $0 == ControlPoint.opStopOrPause }.count == 1)
    }

    @Test func holdingTurnedOffBeforeControlIsGrantedSendsNoIncline() {
        recording.start("Treadmill")
        recording.setHolding(true)
        run(2, speed: 2)
        #expect(port.written == [ControlPoint.opRequestControl])
        recording.setHolding(false)
        port.answer(ControlPoint.opRequestControl, .success)
        run(30, speed: 2)
        #expect(!port.written.contains(ControlPoint.opSetTargetInclination))
    }
}
