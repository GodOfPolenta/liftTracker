// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct HealthKitMappingTests {
    private let start = Date(timeIntervalSince1970: 1_797_933_600)

    private func sample(_ value: HealthSample.Value, seconds: TimeInterval = 0) -> HealthSample {
        HealthSample(
            id: "A-1", start: start, end: start + seconds, utcOffsetSeconds: 3600, source: "com.example.watch",
            value: value)
    }

    private func record(_ name: String, _ value: Double) -> HealthRecord? {
        HealthKitMapping.record("HKQuantityTypeIdentifier" + name, sample(.quantity(value)))
    }

    @Test func exerciseNamesAreTheOnesOfTheOtherApps() {
        for type in 0...3000 {
            let name = HealthNames.exerciseTypeName(type)
            #expect(name.wholeMatch(of: #/[a-z0-9_]{1,64}/#) != nil)
        }
        #expect(HealthNames.exerciseTypeName(67) == "snowboarding")
        #expect(HealthNames.exerciseTypeName(50) == "strength_training")
        #expect(HealthNames.exerciseTypeName(37, indoor: true) == "running_treadmill")
        #expect(HealthNames.exerciseTypeName(37) == "running")
        #expect(HealthNames.exerciseTypeName(46, openWater: true) == "swimming_open_water")
        #expect(HealthNames.exerciseTypeName(-1) == "other_workout")
        #expect(HealthNames.exerciseTypeName(3000) == "other_workout")
    }

    @Test func quantitiesBecomeTheRecordsOfTheContract() {
        #expect(record("BodyMass", 71.5)?.data == .value(71.5))
        #expect(record("BodyFatPercentage", 0.25)?.data == .value(25))
        #expect(record("HeartRate", 91.6)?.data
            == .heartRate([HeartRateSample(at: HealthInstant(start, offsetSeconds: 3600), bpm: 92)]))
        #expect(record("RestingHeartRate", 58)?.data == .count(58))
        #expect(record("StepCount", 120)?.type == .steps)
        #expect(record("StepCount", .nan) == nil)
        #expect(record("HeartRateVariabilitySDNN", 40) == nil)
        #expect(HealthKitMapping.identifiers.count == HealthKitMapping.quantities.count + 2)
    }

    @Test func distanceElevationGainAndMaximumSpeedAreSentInSiUnits() throws {
        let values = HealthWorkoutValues(
            activityType: 37, distanceM: 5230.5, elevationGainM: 84, maxSpeedMps: 16.4)
        let found = HealthKitMapping.record(
            HealthKitMapping.workoutIdentifier, sample(.workout(values), seconds: 1800))
        #expect(found?.data == .exercise(ExerciseData(
            exerciseType: "running", distanceM: 5230.5, elevationGainM: 84, maxSpeedMps: 16.4)))
        #expect(found?.source == "com.example.watch")
    }

    @Test func totalsWithoutDataStayEmpty() {
        let found = HealthKitMapping.record(
            HealthKitMapping.workoutIdentifier, sample(.workout(HealthWorkoutValues(activityType: 37))))
        #expect(found?.data == .exercise(ExerciseData(exerciseType: "running")))
    }

    private func sleep(_ id: String, _ from: Double, _ to: Double, _ category: Int, source: String = "w")
        -> SleepSample {
        SleepSample(
            id: id, start: start + from * 60, end: start + to * 60, utcOffsetSeconds: 0, source: source,
            category: category)
    }

    @Test func sleepSamplesOfANightAreOneRecord() {
        let records = SleepSessions.records([
            sleep("b", 60, 120, 4), sleep("a", 0, 60, 3), sleep("z", 0, 500, 0),
            sleep("c", 150, 200, 2), sleep("d", 400, 430, 1),
        ])
        #expect(records.map(\.id) == ["sleep.a", "sleep.d"])
        #expect(records[0].endAt?.date == start + 200 * 60)
        guard case .sleep(let stages) = records[0].data else { return }
        #expect(stages.map(\.stage) == [.light, .deep, .awake])
    }

    @Test func inBedAloneIsNoSleep() {
        #expect(SleepSessions.records([sleep("z", 0, 500, 0)]).isEmpty)
    }
}
