// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct HealthBatchesTests {
    private let at = HealthInstant(Date(timeIntervalSince1970: 1_797_789_720))

    private func record(_ id: String, _ data: HealthData = .count(1)) -> HealthRecord {
        HealthRecord(id: id, type: .steps, startAt: at, data: data)
    }

    private func size(_ json: String, _ key: String) throws -> Int {
        let object = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any]
        return try #require(object?[key] as? [Any]).count
    }

    @Test func nothingToSendMakesNoRequest() {
        #expect(HealthBatches.of(HealthDelta()).requests.isEmpty)
    }

    @Test func atMost1000EntriesPerRequestDeletionsIncluded() throws {
        let delta = HealthDelta(
            records: (0..<1500).map { record("r\($0)") }, deletedIds: (0..<600).map { "d\($0)" })
        let requests = HealthBatches.of(delta).requests
        #expect(requests.map { $0.records + $0.deletions } == [1000, 1000, 100])
        #expect(try requests.reduce(0) { try $0 + size($1.json, "records") } == 1500)
        #expect(try requests.reduce(0) { try $0 + size($1.json, "deleted_ids") } == 600)
    }

    @Test func requestsStayWithinTheByteLimit() {
        let requests = HealthBatches.of(HealthDelta(records: (0..<20).map { record("r\($0)") }), maxBytes: 500)
            .requests
        #expect(requests.count > 1)
        #expect(requests.allSatisfy { $0.json.utf8.count <= 500 })
        #expect(requests.reduce(0) { $0 + $1.records } == 20)
    }

    @Test func aRecordTooBigForAnyRequestIsSkipped() {
        let records = [record("a"), record(String(repeating: "b", count: 100))]
        let result = HealthBatches.of(HealthDelta(records: records), maxBytes: 150)
        #expect(result.requests.reduce(0) { $0 + $1.records } == 1)
        #expect(result.skipped == 1)
    }

    @Test func recordsTheBackendWouldRefuseAreCleanedOrSkipped() {
        #expect(HealthRules.sanitize(record("bad id")) == nil)
        #expect(HealthRules.sanitize(record("a", .value(-1))) == nil)
        #expect(HealthRules.sanitize(record("a", .count(-1))) == nil)
        var backwards = record("a")
        backwards.endAt = HealthInstant(at.date - 1)
        #expect(HealthRules.sanitize(backwards) == nil)
        #expect(HealthRules.sanitize(record("a", .heartRate([HeartRateSample(at: at, bpm: 0)]))) == nil)
        let invalid = ExerciseData(exerciseType: "running", elevationGainM: -3, maxSpeedMps: .nan)
        #expect(HealthRules.sanitize(record("a", .exercise(invalid)))?.data
            == .exercise(ExerciseData(exerciseType: "running")))
    }

    @Test func theLastChangeOfAnIdWins() {
        let delta = HealthDelta.of([.upsert(record("a")), .delete("b"), .delete("a"), .upsert(record("b"))])
        #expect(delta.records.map(\.id) == ["b"])
        #expect(delta.deletedIds == ["a"])
    }
}
