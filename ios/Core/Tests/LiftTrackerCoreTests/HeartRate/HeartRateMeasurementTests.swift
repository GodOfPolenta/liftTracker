// SPDX-License-Identifier: AGPL-3.0-or-later
import Testing
@testable import LiftTrackerCore

@MainActor
struct HeartRateMeasurementTests {
    @Test func freshReadingHasContactFlagsAndTheBpm() {
        #expect(HeartRateMeasurement.encode(72, ageMs: 500) == [0x06, 72])
        #expect(HeartRateMeasurement.encode(72, ageMs: 9_999) == [0x06, 72])
    }

    @Test func staleReadingReportsNoContactAndZero() {
        #expect(HeartRateMeasurement.encode(72, ageMs: 10_000) == [0x04, 0])
        #expect(HeartRateMeasurement.encode(72, ageMs: 60_000) == [0x04, 0])
    }

    @Test func bpmIsClampedTo1Through255() {
        #expect(HeartRateMeasurement.encode(0, ageMs: 0) == [0x06, 1])
        #expect(HeartRateMeasurement.encode(300, ageMs: 0) == [0x06, 0xFF])
        #expect(HeartRateMeasurement.encode(255, ageMs: 0) == [0x06, 0xFF])
    }

    @Test func reads8And16BitValues() {
        #expect(HeartRateMeasurement.parse([0x00, 72]) == 72)
        #expect(HeartRateMeasurement.parse([0x06, 200]) == 200)
        #expect(HeartRateMeasurement.parse([0x01, 0x2C, 0x01]) == 300)
        // Energy and RR intervals after the value are ignored.
        #expect(HeartRateMeasurement.parse([0x18, 72, 1, 0, 2, 0]) == 72)
    }

    @Test func noContactZeroAndShortValuesAreNoReading() {
        for value: [UInt8] in [[0x04, 72], [0x00, 0], [0x01, 72], [0x00], []] {
            #expect(HeartRateMeasurement.parse(value) == nil)
        }
    }

    @Test func theFirstSourceWithAReadingWins() {
        #expect(chooseHeartRate(watch: 1, strap: 2, machine: 3) == HeartRate(bpm: 1, source: .watch))
        #expect(chooseHeartRate(watch: nil, strap: 2, machine: 3) == HeartRate(bpm: 2, source: .strap))
        #expect(chooseHeartRate(watch: nil, strap: nil, machine: 3) == HeartRate(bpm: 3, source: .machine))
        #expect(chooseHeartRate(watch: nil, strap: nil, machine: nil) == nil)
    }

    @Test func aReadingLasts10SecondsAndNoContactEndsIt() {
        var fresh = FreshHeartRate()
        fresh.set(100, atMs: 1_000)
        #expect(fresh.get(10_999) == 100)
        #expect(fresh.get(11_000) == nil)
        fresh.set(nil, atMs: 2_000)
        #expect(fresh.get(2_000) == nil)
    }

    @Test func theStrongestStrapIsTakenNeverTheTreadmill() {
        let seen = ["treadmill": -30, "near": -50, "far": -80]
        #expect(strongestStrap(seen, excluded: "treadmill") == "near")
        #expect(strongestStrap(["treadmill": -30], excluded: "treadmill") == nil)
    }
}
