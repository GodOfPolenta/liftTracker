// SPDX-License-Identifier: AGPL-3.0-or-later
import Testing
@testable import LiftTrackerCore

@MainActor
struct TreadmillHandoffTests {
    private let values = MemoryKeyValues()
    private let handoff: TreadmillHandoff
    private let first = SetRef(workoutId: workoutId, setId: setId)
    private let second = SetRef(workoutId: otherSetId, setId: "0190b3a0-0000-7000-8000-000000000004")

    init() { handoff = TreadmillHandoff(values) }

    private func header(_ id: String) -> CardioHeader {
        CardioHeader(
            id: id, name: "Treadmill", startedAtMs: trainingStartMs, summary: CardioSummary(durationS: 60),
            endedAtMs: trainingStartMs
        )
    }

    @Test func onlyUuidsMakeAReference() {
        #expect(setRef(first.workoutId, first.setId) != nil)
        #expect(setRef(first.workoutId, "set 1") == nil)
        #expect(setRef(nil, first.setId) == nil)
        #expect(setRef("\"}", first.setId) == nil)
    }

    @Test func withoutASetThereIsNoResult() {
        handoff.started("a")
        #expect(!handoff.saved(header("a")))
        #expect(handoff.result == "")
    }

    @Test func aNewerCallReplacesTheWaitingOneAndANullDistanceIsKept() {
        handoff.open(first, runningId: nil)
        handoff.open(second, runningId: nil)
        handoff.started("a")
        #expect(handoff.saved(header("a")))
        let result = handoff.result
        #expect(result.contains(second.setId))
        #expect(result.contains("\"distance_m\":null"))
        handoff.taken("an older one")
        #expect(handoff.result == result)
        handoff.taken(result)
        #expect(handoff.result == "")
    }

    @Test func openingByHandAndDiscardingClearTheWaitingSet() {
        handoff.open(first, runningId: nil)
        handoff.clearPending()
        handoff.started("a")
        #expect(!handoff.saved(header("a")))

        handoff.open(first, runningId: nil)
        handoff.started("b")
        handoff.discarded("b")
        handoff.started("c")
        #expect(!handoff.saved(header("c")))
    }

    @Test func aSetAskedForDuringASessionBelongsToItAndAnEmptySessionGivesItBack() {
        handoff.open(first, runningId: "a")
        handoff.nothingRecorded("a")
        handoff.started("b")
        #expect(handoff.saved(header("b")))
    }

    @Test func theRangeAndTheTreadmillAreRemembered() {
        let memory = TreadmillMemory(values)
        #expect(memory.range == HeartRange())
        #expect(memory.treadmill == nil)
        memory.range = HeartRange(lowBpm: 130, highBpm: 150, maxInclinePercent: 6)
        memory.treadmill = RememberedTreadmill(id: "id", name: nil)

        #expect(TreadmillMemory(values).range == HeartRange(lowBpm: 130, highBpm: 150, maxInclinePercent: 6))
        #expect(TreadmillMemory(values).treadmill == RememberedTreadmill(id: "id", name: nil))
    }

    @Test func theRangeIsChosenByChangingOrConfirmingItsValues() {
        let memory = TreadmillMemory(values)
        #expect(!memory.rangeChosen)
        memory.range = memory.range.withMaxIncline(5, machineMaxPercent: 15)
        #expect(!memory.rangeChosen)
        #expect(memory.range.maxInclinePercent == 5)
        memory.confirmRange()
        #expect(TreadmillMemory(values).rangeChosen)
        #expect(memory.range == HeartRange(maxInclinePercent: 5))
    }

    @Test func changingTheRangeChoosesIt() {
        let memory = TreadmillMemory(values)
        memory.range = memory.range.withLow(120)
        #expect(memory.rangeChosen)
        #expect(memory.range.lowBpm == 120)
    }

    @Test func theDevicesOfAScanPutFitnessMachinesFirst() {
        var found = FoundDevices()
        let isNew = [
            found.add(FoundDevice(id: "a", name: "A", rssi: -40, advertisesFtms: false)),
            found.add(FoundDevice(id: "b", name: nil, rssi: -80, advertisesFtms: true)),
            found.add(FoundDevice(id: "c", name: nil, rssi: -10, advertisesFtms: false)),
            found.add(FoundDevice(id: "a", name: "A", rssi: -50, advertisesFtms: false)),
        ]
        #expect(isNew == [true, true, true, false])
        #expect(found.list.map(\.id) == ["b", "a"])
    }
}
