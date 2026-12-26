// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

private let start: Int64 = 1_797_933_600_000 // 2026-12-22T10:00:00Z

@MainActor
struct CardioRecorderTests {
    private let recorder = CardioRecorder()

    private func add(
        _ second: Int64,
        speed: Double? = nil,
        incline: Double? = nil,
        distance: Int? = nil,
        heartRate: Int? = nil,
        energy: Int? = nil
    ) {
        recorder.add(TreadmillReading(
            atMs: second * 1000, speedMps: speed, inclinePercent: incline, totalDistanceM: distance,
            heartRateBpm: heartRate, totalEnergyKcal: energy
        ))
    }

    private func session(_ target: HeartRange? = nil) -> CardioSession {
        CardioSession(
            id: "id", name: "Treadmill", startedAtMs: start, endedAtMs: start + 5_000, timeZone: "Europe/Rome",
            machine: nil, summary: recorder.summary(5), samples: recorder.samples(), updatedAtMs: start + 5_000,
            hrSource: recorder.heartSource, hrTarget: target
        )
    }

    private func document(_ json: String) throws -> [String: Any] {
        try #require(try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any])
    }

    @Test func readingsAreAveragedOverFiveSecondsAndTheDistanceIsTheLastOne() {
        add(0, speed: 1.0, incline: 1.0, distance: 500, heartRate: 100)
        add(4, speed: 2.0, incline: 2.0, distance: 506, heartRate: 111)
        add(5, speed: 3.0, distance: 509)

        #expect(recorder.samples() == [
            CardioSample(tS: 0, speedMps: 1.5, inclinePercent: 1.5, distanceM: 6.0, hrBpm: 105.5),
            CardioSample(tS: 5, speedMps: 3.0, inclinePercent: nil, distanceM: 9.0, hrBpm: nil),
        ])
    }

    @Test func windowsWithoutReadingsAreSkipped() {
        add(1, speed: 1.0)
        add(2)
        add(7)
        add(23, speed: 1.0)

        #expect(recorder.samples().map(\.tS) == [0, 20])
    }

    @Test func theSummaryUsesTheMovingTimeAndTheMachineCounters() {
        add(0, speed: 0.0, distance: 1000, heartRate: 90, energy: 10)
        add(5, speed: 2.0, distance: 1010, heartRate: 120, energy: 11)
        add(10, speed: 3.0, distance: 1025, heartRate: 150, energy: 14)

        let summary = recorder.summary(15)

        #expect(summary.durationS == 15)
        #expect(summary.distanceM == 25.0)
        #expect(summary.avgSpeedMps == 2.5)
        #expect(summary.maxSpeedMps == 3.0)
        #expect(summary.avgHrBpm == 120.0)
        #expect(summary.maxHrBpm == 150.0)
        #expect(summary.energyKcal == 4)
    }

    @Test func aMachineCounterThatStartsAgainKeepsCounting() {
        add(0, distance: 100)
        add(5, distance: 150)
        add(10, distance: 0)
        add(15, distance: 20)

        #expect(recorder.summary(20).distanceM == 70.0)
    }

    @Test func withoutAMachineDistanceItIsIntegratedFromTheSpeedNotAcrossAGap() {
        for second in 0...10 { add(Int64(second), speed: 2.0, incline: 10.0) }
        add(100, speed: 2.0, incline: 10.0)

        let summary = recorder.summary(100)

        // 10 s of readings plus at most 10 s of the gap.
        #expect(summary.distanceM == 40.0)
        #expect(summary.elevationGainM == 4.0)
        #expect(recorder.samples().map(\.distanceM) == [nil, nil, nil, nil])
    }

    @Test func elevationCountsOnlyUphillIncrements() {
        add(0, incline: 5.0, distance: 0)
        add(4, incline: 5.0, distance: 100)
        add(5, incline: -3.0, distance: 200)
        add(10, incline: 10.0, distance: 250)

        #expect(recorder.summary(15).elevationGainM == 10.0)
    }

    @Test func notAvailableValuesOfTheMachineAreIgnored() {
        let data = TreadmillData(inclinationPercent: 3276.7, totalEnergyKcal: 0xFFFF, heartRateBpm: 0)
        #expect(TreadmillReading.of(0, data) == TreadmillReading(atMs: 0))
    }

    @Test func theDocumentFollowsTheContractWithoutHeartRate() throws {
        add(0, speed: 2.0, distance: 0)
        let json = CardioJson.encode(session())
        let doc = try document(json)

        #expect(Set(doc.keys) == [
            "schema", "id", "kind", "name", "started_at", "ended_at", "time_zone", "machine", "hr_source",
            "summary", "samples", "notes", "updated_at",
        ])
        #expect(doc["schema"] as? String == "lifttracker.cardio/1")
        #expect(doc["kind"] as? String == "treadmill")
        #expect(doc["started_at"] as? String == "2026-12-22T10:00:00Z")
        #expect(doc["hr_source"] is NSNull)
        #expect(doc["notes"] is NSNull)
        #expect((doc["summary"] as? [String: Any])?["avg_hr_bpm"] is NSNull)
        let samples = try #require(doc["samples"] as? [String: Any])
        #expect(Set(samples.keys) == ["t_s", "speed_mps", "incline_percent", "distance_m", "hr_bpm"])
        #expect((samples["hr_bpm"] as? [Any])?.count == 1)
        #expect((samples["hr_bpm"] as? [Any])?.first is NSNull)
        #expect(try CardioJson.header(json).summary.avgHrBpm == nil)
        #expect(try CardioJson.header(json).summary == recorder.summary(5))
    }

    /// The same text the Android app writes: order, number formats and nulls.
    @Test func theDocumentIsWrittenAsTheOtherAppWritesIt() {
        add(0, speed: 2.0, distance: 0)
        var value = session()
        value.name = "a \"b\" / è\n"
        let expected = #"{"schema":"lifttracker.cardio/1","id":"id","kind":"treadmill","name":"a \"b\" / è\n","#
            + #""started_at":"2026-12-22T10:00:00Z","ended_at":"2026-12-22T10:00:05Z","time_zone":"Europe/Rome","#
            + #""machine":null,"hr_source":null,"summary":{"duration_s":5,"distance_m":0.0,"avg_speed_mps":2.0,"#
            + #""max_speed_mps":2.0,"avg_incline_percent":null,"elevation_gain_m":null,"avg_hr_bpm":null,"#
            + #""max_hr_bpm":null,"energy_kcal":null},"samples":{"t_s":[0],"speed_mps":[2.0],"#
            + #""incline_percent":[null],"distance_m":[0.0],"hr_bpm":[null]},"notes":null,"#
            + #""updated_at":"2026-12-22T10:00:05Z"}"#
        #expect(CardioJson.encode(value) == expected)
    }

    @Test func instantsKeepMillisecondsAndReadFinerFractions() {
        #expect(CardioInstant.string(start + 120) == "2026-12-22T10:00:00.120Z")
        #expect(CardioInstant.parse("2026-12-22T10:00:00.120Z") == start + 120)
        #expect(CardioInstant.parse("2026-12-22T10:00:00.120456Z") == start + 120)
        #expect(CardioInstant.string(0) == "1970-01-01T00:00:00Z")
        #expect(CardioInstant.parse("2028-02-29T23:59:59Z").map(CardioInstant.string) == "2028-02-29T23:59:59Z")
        #expect(CardioInstant.parse("yesterday") == nil)
        #expect(throws: (any Error).self) { try CardioJson.header("{}") }
    }

    @Test func aSessionCutAtAnEndLeavesOutLaterRowsAndKeepsItsTotals() {
        add(0, speed: 2.0, distance: 100, energy: 10)
        add(10, speed: 2.0, distance: 120, energy: 12)
        add(11, speed: 0.0)
        add(60, speed: 0.0, distance: 0, energy: 20)
        recorder.addHeartRate(60_000, 90, .strap)

        let cut = recorder.upTo(10_000)

        #expect(cut.samples().map(\.tS) == [0, 10])
        #expect(cut.summary(10).distanceM == 20.0)
        #expect(cut.summary(10).energyKcal == 2)
        #expect(cut.summary(10).avgHrBpm == nil)
        #expect(cut.heartSource == nil)
        #expect(cut.lastReadingMs == 10_000)
    }

    @Test func heartRateFromOutsideFillsTheRowsAndTheMostUsedSourceIsNamed() {
        add(0, speed: 2.0)
        recorder.addHeartRate(1_000, 100, .strap)
        recorder.addHeartRate(2_000, 110, .watch)
        recorder.addHeartRate(3_000, 120, .watch)
        recorder.addHeartRate(20_000, 130, .strap)
        recorder.addHeartRate(21_000, 130, .watch)

        #expect(recorder.samples().map(\.hrBpm) == [110.0, 130.0])
        #expect(recorder.heartSource == .watch)
        #expect(recorder.lastReadingMs == 0)
    }

    @Test func theRangeHeldIsPartOfTheDocument() {
        add(0, speed: 2.0)
        let json = CardioJson.encode(session(HeartRange(lowBpm: 125, highBpm: 135, maxInclinePercent: 8.0)))

        #expect(json.contains(#""hr_target":{"low_bpm":125,"high_bpm":135,"max_incline_percent":8.0}"#))
    }

    @Test func heartRateFromTheTreadmillNamesItsSource() throws {
        add(0, heartRate: 100)

        #expect(try document(CardioJson.encode(session()))["hr_source"] as? String == "machine")
    }
}
