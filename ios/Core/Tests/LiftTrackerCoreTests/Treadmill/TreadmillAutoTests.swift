// SPDX-License-Identifier: AGPL-3.0-or-later
import Testing
@testable import LiftTrackerCore

@MainActor
private final class FakeStrap: StrapMonitoring {
    var value: Int?
    var wanted = false

    func bpm() -> Int? { wanted ? value : nil }

    func setWanted(_ wanted: Bool, treadmillId: String?) { self.wanted = wanted }
}

@MainActor
private final class FakeWatch: LiveHeartSource {
    var value: Int?

    func bpm() -> Int? { value }
}

@MainActor
private final class AutoRig {
    let time = treadmillTime()
    let store = CardioFileStore(folder: temporaryFolder())
    let control: FakeControl
    let link: FakeLink
    let strap = FakeStrap()
    let watch = FakeWatch()
    let values = MemoryKeyValues()
    let handoff: TreadmillHandoff

    var speed = 0.0
    var metres = 0
    var machineHeart: Int?

    init() {
        control = FakeControl(time)
        link = FakeLink(time, control: control)
        handoff = TreadmillHandoff(values)
    }

    func connected() -> TreadmillRecording {
        let recording = TreadmillRecording(
            scheduler: time, store: store, sources: HeartSources(watch: watch, strap: strap), handoff: handoff
        )
        recording.sessionName = { _ in "Treadmill" }
        recording.connect(link)
        return recording
    }

    /// One notification a second, then the tick of that second.
    func run(_ seconds: Int) {
        for _ in 0..<seconds {
            metres += Int(speed)
            link.send(MachineData(
                speedMps: speed, totalDistanceM: metres, inclinationPercent: control.incline,
                heartRateBpm: machineHeart
            ))
            time.advance(1_000)
        }
    }
}

@MainActor
struct TreadmillAutoTests {
    private let rig = AutoRig()

    @Test func theBeltStartsAndEndsTheSessionByItself() throws {
        let recording = rig.connected()
        rig.speed = 2.0
        rig.run(3)
        #expect(recording.state.phase == .connected)
        rig.run(1)
        #expect(recording.state.phase == .recording)
        rig.run(56)
        rig.speed = 0.0
        rig.run(180)
        #expect(recording.state.phase == .recording)
        rig.run(2)

        #expect(recording.state.phase == .connected)
        let summary = try #require(recording.state.finished).summary
        // Ends at the last movement, and begins with the movement that started it.
        #expect(abs(Double(summary.durationS) - 59) <= 1)
        #expect(abs(try #require(summary.distanceM) - 118) <= 4)
    }

    @Test func afterADiscardTheBeltHasToBeStillBeforeTheNextOne() {
        let recording = rig.connected()
        rig.speed = 2.0
        rig.run(10)
        recording.stop()
        recording.discard()
        rig.run(20)
        #expect(recording.state.phase == .connected)
        rig.speed = 0.0
        rig.run(2)
        rig.speed = 2.0
        rig.run(5)
        #expect(recording.state.phase == .recording)
    }

    @Test func theWatchComesBeforeTheStrapAndTheStrapBeforeTheMachine() throws {
        let recording = rig.connected()
        rig.speed = 2.0
        rig.machineHeart = 90
        rig.run(10)
        #expect(recording.state.live.heartSource == .machine)
        #expect(rig.strap.wanted)
        rig.strap.value = 100
        rig.run(5)
        #expect(recording.state.live.heartSource == .strap)
        rig.watch.value = 120
        rig.run(60)
        #expect(recording.state.live.heartRateBpm == 120)
        #expect(!rig.strap.wanted)
        recording.stop()

        recording.save()
        let saved = try #require(rig.store.sessions().first)
        let json = try #require(rig.store.json(saved.header.id))
        #expect(json.contains(#""hr_source":"watch""#))
        #expect(!json.contains("hr_target"))
    }

    @Test func holdingIsOffUntilTurnedOnAndOnlyDuringASession() throws {
        let recording = rig.connected()
        rig.watch.value = 170
        rig.control.incline = 8.0
        recording.setHolding(true)
        rig.run(2)
        #expect(!recording.state.control.on)
        rig.speed = 2.0
        rig.run(60)
        #expect(rig.control.commands.isEmpty)

        recording.setRange(HeartRange(lowBpm: 120, highBpm: 140, maxInclinePercent: 10))
        recording.setHolding(true)
        rig.run(21)
        #expect(rig.control.commands == [6.0, 4.0])

        recording.stop()
        #expect(recording.state.control.offReason == .sessionEnded)
        rig.run(60)
        #expect(rig.control.commands.count == 2)
        recording.save()
        let saved = try #require(rig.store.sessions().first)
        let json = try #require(rig.store.json(saved.header.id))
        #expect(json.contains(#""hr_target":{"low_bpm":120"#))
    }

    @Test func aRefusedCommandAndALostLinkTurnHoldingOff() {
        let recording = rig.connected()
        rig.watch.value = 170
        rig.control.incline = 8.0
        rig.speed = 2.0
        rig.run(10)
        rig.control.accepts = false
        recording.setHolding(true)
        rig.run(2)
        #expect(recording.state.control.offReason == .commandFailed)

        rig.control.accepts = true
        recording.setHolding(true)
        rig.run(2)
        let sent = rig.control.commands.count
        rig.link.drop()
        #expect(recording.state.control.offReason == .linkLost)
        rig.time.advance(TreadmillRecording.retryMs + 1)
        rig.run(60)
        #expect(rig.control.commands.count == sent)
        #expect(rig.control.stops == 0)
    }

    @Test func stoppingTheBeltSendsOnlyTheStopAndTurnsHoldingOff() {
        let recording = rig.connected()
        rig.watch.value = 130
        rig.speed = 2.0
        rig.run(10)
        recording.setHolding(true)
        recording.stopBelt()

        #expect(rig.control.stops == 1)
        #expect(!recording.state.control.on)
        #expect(rig.control.commands.isEmpty)
        rig.control.accepts = false
        recording.stopBelt()
        #expect(recording.state.notice == .stopFailed)
    }

    @Test func savingASessionOpenedForASetGivesItsResultOnce() throws {
        let recording = rig.connected()
        recording.openForSet(SetRef(workoutId: workoutId, setId: setId))
        rig.speed = 2.0
        rig.run(20)
        recording.stop()

        #expect(recording.save())
        let result = TreadmillHandoff(rig.values).result
        #expect(result.contains("\"set\":\"\(setId)\""))
        #expect(result.contains("\"duration_s\":"))
        rig.handoff.taken(result)
        #expect(TreadmillHandoff(rig.values).result == "")
    }

    @Test func aSessionStoppedAfterTheScreenWasLeftDropsTheLink() {
        let recording = rig.connected()
        rig.speed = 2.0
        rig.run(10)
        recording.disconnect()
        #expect(recording.state.phase == .recording)
        recording.stop()

        #expect(recording.state.phase == .idle)
        #expect(recording.state.finished != nil)
        #expect(recording.state.control.machine == nil)
        #expect(rig.link.closes == 1)
    }
}
