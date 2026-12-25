// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct HealthJsonTests {
    // 2026-12-20T18:02:00+01:00 and 19:05:00+01:00
    private let start = HealthInstant(Date(timeIntervalSince1970: 1_797_786_120), offsetSeconds: 3600)
    private let end = HealthInstant(Date(timeIntervalSince1970: 1_797_789_900), offsetSeconds: 3600)

    private func assertJson(_ expected: String, _ record: HealthRecord) throws {
        let want = try JSONSerialization.jsonObject(with: Data(expected.utf8)) as? NSDictionary
        let got = try JSONSerialization.jsonObject(with: Data(HealthJson.record(record).utf8)) as? NSDictionary
        #expect(want != nil && want == got, "\(HealthJson.record(record))")
    }

    @Test func instantsKeepTheirOffset() {
        #expect(start.iso == "2026-12-20T18:02:00+01:00")
        #expect(HealthInstant(start.date).iso == "2026-12-20T17:02:00Z")
        #expect(HealthInstant(start.date + 0.5, offsetSeconds: -34_200).iso == "2026-12-20T07:32:00.5-09:30")
    }

    @Test func heartRateRecordAsInTheContract() throws {
        let sample = HeartRateSample(at: HealthInstant(start.date + 5, offsetSeconds: 3600), bpm: 92)
        try assertJson(
            """
            {"id":"5f0c","type":"heart_rate","start_at":"2026-12-20T18:02:00+01:00",
            "end_at":"2026-12-20T19:05:00+01:00","source":"com.example.watch",
            "data":{"samples":[{"at":"2026-12-20T18:02:05+01:00","bpm":92}]}}
            """,
            HealthRecord(
                id: "5f0c", type: .heartRate, startAt: start, endAt: end, source: "com.example.watch",
                data: .heartRate([sample])))
    }

    @Test func singleValuesUseTheKeyOfTheirType() throws {
        let expected = [
            "body_mass": "kg", "lean_mass": "kg", "bone_mass": "kg", "body_water_mass": "kg",
            "body_fat": "percent", "height": "m", "resting_heart_rate": "bpm", "hrv_rmssd": "ms",
            "vo2_max": "ml_per_kg_min", "steps": "count", "active_energy": "kcal", "total_energy": "kcal",
        ]
        let keys = HealthType.allCases.compactMap { type in type.valueKey.map { (type.wire, $0) } }
        #expect(Dictionary(uniqueKeysWithValues: keys) == expected)
        try assertJson(
            #"{"id":"a","type":"body_mass","start_at":"2026-12-20T17:02:00Z","data":{"kg":71.5}}"#,
            HealthRecord(id: "a", type: .bodyMass, startAt: HealthInstant(start.date), data: .value(71.5)))
    }

    @Test func sleepStages() throws {
        try assertJson(
            """
            {"id":"s","type":"sleep","start_at":"2026-12-20T18:02:00+01:00","end_at":"2026-12-20T19:05:00+01:00",
            "data":{"stages":[{"stage":"out_of_bed","start_at":"2026-12-20T18:02:00+01:00",
            "end_at":"2026-12-20T19:05:00+01:00"}]}}
            """,
            HealthRecord(
                id: "s", type: .sleep, startAt: start, endAt: end,
                data: .sleep([SleepStage(stage: .outOfBed, startAt: start, endAt: end)])))
    }

    @Test func exerciseKeepsUnknownFieldsAsNull() throws {
        try assertJson(
            """
            {"id":"e","type":"exercise","start_at":"2026-12-20T18:02:00+01:00",
            "data":{"exercise_type":"snowboarding","title":null,"distance_m":null,"active_kcal":310.0,
            "total_kcal":null,"elevation_gain_m":null,"max_speed_mps":null,"steps":12}}
            """,
            HealthRecord(
                id: "e", type: .exercise, startAt: start,
                data: .exercise(ExerciseData(exerciseType: "snowboarding", activeKcal: 310, steps: 12))))
    }

    @Test func exerciseTotalsInSiUnits() throws {
        try assertJson(
            """
            {"id":"e","type":"exercise","start_at":"2026-12-20T18:02:00+01:00",
            "data":{"exercise_type":"snowboarding","title":null,"distance_m":8200.0,"active_kcal":null,
            "total_kcal":null,"elevation_gain_m":35.0,"max_speed_mps":16.4,"steps":null}}
            """,
            HealthRecord(
                id: "e", type: .exercise, startAt: start,
                data: .exercise(ExerciseData(
                    exerciseType: "snowboarding", distanceM: 8200, elevationGainM: 35, maxSpeedMps: 16.4))))
    }
}
