// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

@MainActor
private final class Warnings: BeltWarningSink {
    var count = 0
    func expect(inMs ms: Int64) { count += 1 }
    func warn() { count += 1 }
    func clear() {}
}

/// Machines other than a treadmill (docs/cardio-machines.md).
@MainActor
final class CardioMachineTests {
    private let time = treadmillTime()
    private let store = CardioFileStore(folder: temporaryFolder())
    private let memory = TreadmillMemory(MemoryKeyValues())
    private let handoff = TreadmillHandoff(MemoryKeyValues())
    private let warnings = Warnings()
    private lazy var control = FakeControl(time)
    private lazy var bike = FakeLink(time, control: control, kind: .bike)
    private var events: [String] = []
    private var cadence = 0.0

    private func connected(_ link: FakeLink? = nil) -> TreadmillRecording {
        let recording = TreadmillRecording(
            scheduler: time, store: store, memory: memory, handoff: handoff,
            outputs: TreadmillOutputs(belt: warnings, onEvent: { [weak self] in self?.events.append($0) }),
            zone: { "UTC" })
        recording.sessionName = { "Name of \($0.rawValue)" }
        recording.connect(link ?? bike)
        return recording
    }

    /// One notification a second with the cadence alone, then the tick of that second.
    private func run(_ seconds: Int) {
        for _ in 0..<seconds {
            bike.send(MachineData(cadencePerMin: cadence))
            time.advance(1_000)
        }
    }

    @Test func aBikeStartsAndEndsASessionByItselfFromItsCadence() throws {
        let recording = connected()
        run(5)
        #expect(recording.state.phase == .connected)
        #expect(recording.state.kind == .bike)
        #expect(!recording.state.canStopBelt)
        cadence = 70
        run(4)
        #expect(recording.state.phase == .recording)
        run(56)
        cadence = 0
        run(182)

        #expect(recording.state.phase == .connected)
        let finished = try #require(recording.state.finished)
        #expect(finished.kind == .bike)
        #expect(finished.name == "Name of bike")
        #expect(abs(finished.summary.durationS - 59) <= 1)
        // The window in which the pedals stop averages both.
        #expect(abs((finished.summary.avgCadencePerMin ?? 0) - 68.8) < 0.1)
        #expect(events.isEmpty)
    }

    @Test func aTickedSetAndOnePressSendNoCommandWarningOrEvent() {
        let recording = connected()
        cadence = 70
        run(10)
        recording.endNow()
        run(20)
        cadence = 0
        run(2)
        let ref = SetRef(workoutId: workoutId, setId: setId)
        recording.openForSet(ref)
        cadence = 70
        run(10)
        recording.setDone(ref)
        run(30)
        recording.stopBelt()
        recording.startBelt("Name")
        run(10)

        #expect(store.sessions().count == 2)
        #expect(handoff.result.contains("\"set\":\"\(setId)\""))
        #expect(!recording.state.stoppingBelt)
        #expect(control.stops == 0 && control.starts == 0 && control.commands.isEmpty && control.levels.isEmpty)
        #expect(warnings.count == 0)
        #expect(events.isEmpty)
    }

    @Test func anAcceptedResistanceAndTheNextOneFromWhatTheMachineReports() {
        let recording = connected()
        control.resistanceAnswer = nil
        recording.changeResistance(up: true)
        #expect(recording.state.resistance.busy)
        // One command at a time.
        recording.changeResistance(up: true)
        #expect(control.levels == [1])
        control.lateAnswer?(.accepted)
        #expect(!recording.state.resistance.busy)
        control.resistanceAnswer = .accepted
        recording.changeResistance(up: true)
        // The report may lag behind the command, for some seconds.
        bike.send(MachineData(resistanceLevel: 1))
        recording.changeResistance(up: true)
        #expect(control.levels == [1, 2, 3])
        bike.send(MachineData(resistanceLevel: 7))
        time.advance(TreadmillRecording.settleMs + 1)
        recording.changeResistance(up: false)

        #expect(control.levels == [1, 2, 3, 6])
        #expect(recording.state.resistance.failure == nil)
    }

    @Test func aResistanceNotSupportedIsRememberedAndTheControlGoesAway() {
        let recording = connected()
        control.resistanceAnswer = .notSupported
        recording.changeResistance(up: true)

        #expect(recording.state.resistance.range == nil)
        #expect(recording.state.resistance.failure == .notSupported)
        #expect(memory.refusesResistance("bike"))
        recording.disconnect()
        recording.connect(bike)
        #expect(recording.state.resistance == ResistanceState())
    }

    @Test func withoutAnAnswerTheControlStaysAndSaysSo() {
        let recording = connected()
        control.resistanceAnswer = .noAnswer
        recording.changeResistance(up: true)

        #expect(recording.state.resistance.failure == .noAnswer)
        #expect(recording.state.resistance.range == control.resistanceRange)
        #expect(!memory.refusesResistance("bike"))
    }

    @Test func anAnswerOfAnEarlierConnectionChangesNothing() {
        let recording = connected()
        control.resistanceAnswer = nil
        recording.changeResistance(up: true)
        recording.disconnect()
        recording.connect(bike)
        control.lateAnswer?(.noAnswer)

        #expect(recording.state.resistance == ResistanceState(range: control.resistanceRange))
    }

    @Test func oneMachineOfEachKindIsRememberedAndTheKindUsedLast() {
        #expect(memory.lastKind == .treadmill)
        memory.treadmill = RememberedTreadmill(id: "old", name: "Old")
        _ = connected()

        #expect(memory.lastKind == .bike)
        #expect(memory.machine(.bike) == RememberedTreadmill(id: "bike", name: "bike"))
        #expect(memory.treadmill == RememberedTreadmill(id: "old", name: "Old"))
        #expect(memory.machine(.rower) == nil)
    }

    @Test func aTreadmillTakesNoResistanceAndKeepsPowerOutOfItsDocument() throws {
        let treadmill = FakeLink(time, control: control)
        let recording = connected(treadmill)
        #expect(recording.state.resistance.range == nil)
        recording.changeResistance(up: true)
        for _ in 0..<10 {
            treadmill.send(MachineData(speedMps: 2, powerOutputW: 100))
            time.advance(1_000)
        }
        recording.stop()
        recording.save()

        let session = try #require(store.sessions().first)
        let json = try #require(store.json(session.header.id))
        #expect(json.contains("\"kind\":\"treadmill\""))
        #expect(!json.contains("power"))
        #expect(control.levels.isEmpty)
    }

    @Test func movingStillAndUnknownFromTheValuesOfAMachine() {
        var feed = TreadmillFeed()
        #expect(feed.motion(0) == nil)
        feed.add(0, MachineData(powerOutputW: 4))
        #expect(feed.motion(1_000) == 0)
        feed.add(2_000, MachineData(powerOutputW: 5))
        #expect(feed.motion(3_000) == 1)
        // A moving value that is no longer reported is unknown, a still one stays.
        #expect(feed.motion(8_000) == nil)
        feed.add(9_000, MachineData(speedMps: 0, powerOutputW: 0))
        #expect(feed.motion(60_000) == 0)
    }
}

/// A control point that answers every request at once.
@MainActor
private final class AnsweringPort: ControlPointPort {
    var sent: [UInt8] = []
    var result: UInt8? = 0x01
    var client: FtmsControlClient?

    func write(_ bytes: [UInt8], failed: @escaping @MainActor () -> Void) {
        sent.append(bytes[0])
        let answer = bytes[0] == ControlPoint.opRequestControl ? 0x01 : result
        if let answer { client?.received([0x80, bytes[0], answer]) }
    }
}

@MainActor
struct ResistanceCommandTests {
    @Test func controlIsRequestedWithTheFirstResistanceAndAnswersAreToldApart() {
        let time = treadmillTime()
        let port = AnsweringPort()
        let client = FtmsControlClient(
            inclinationRange: nil, resistanceRange: ResistanceRange(min: 1, max: 16, increment: 1),
            port: port, scheduler: time)
        port.client = client
        #expect(port.sent.isEmpty)

        var answers: [CommandResult] = []
        for result: UInt8? in [0x01, 0x02, 0x03, nil] {
            port.result = result
            client.setResistance(3) { answers.append($0) }
        }
        #expect(answers == [.accepted, .notSupported, .refused])
        time.advance(FtmsControlClient.timeoutMs)
        #expect(answers.last == .noAnswer)
        #expect(port.sent == [0, 4, 4, 4, 4])

        // Control lost in the meantime: asked for again, once.
        port.sent = []
        port.result = 0x05
        client.setResistance(3) { answers.append($0) }
        #expect(answers.last == .refused)
        #expect(port.sent == [4, 0, 4])
        port.result = nil
        client.setResistance(3) { answers.append($0) }
        client.invalidate()
        time.advance(1)
        #expect(answers.count == 6 && answers.last == .noAnswer)
    }
}
