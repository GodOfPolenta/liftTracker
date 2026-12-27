// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

/// The same cases as `PushMeterTest.kt`.
struct PushMeterTests {
    private static let g = 9.81
    private let strokes = [Double](repeating: 0.4, count: 5)
    private let cycles = [Double](repeating: 2.5, count: 5)

    /// At rest, or `stroke` metres down and up in `seconds`; `turn` tilts the wrist (rad). Returns the end.
    private func feed(_ meter: inout PushMeter, _ seconds: Double, start: Double = 0, stroke: Double = 0,
                      turn: Double = 0) -> Double {
        let n = Int((seconds * 50).rounded())
        let w = 2 * Double.pi / seconds
        for i in 0..<n {
            let a = Self.g - stroke / 2 * w * w * cos(w * Double(i) / 50)
            meter.add(tS: start + Double(i) / 50 + 0.01, x: a * cos(turn), y: a * sin(turn), z: 0)
        }
        return start + Double(n) / 50
    }

    private func lift(_ strokes: [Double], _ cycles: [Double], _ reps: Int, setup: Double = 0) -> [Push] {
        var meter = PushMeter()
        var end = feed(&meter, 8)
        if setup != 0 { end = feed(&meter, 2.5, start: end, stroke: setup, turn: 1.2) }
        for (stroke, cycle) in zip(strokes, cycles) { end = feed(&meter, cycle, start: end, stroke: stroke) }
        _ = feed(&meter, 8, start: end)
        return meter.pushes(reps: reps)
    }

    @Test func aCleanSet() {
        let found = lift(strokes, cycles, 5)
        #expect(found.count == 5)
        // The way up is the second half of each cycle.
        for (i, push) in found.enumerated() {
            #expect(abs(push.startS - (9.25 + 2.5 * Double(i))) < 0.25)
            #expect(abs(push.strokeM - 0.4) < 0.08)
        }
    }

    @Test func slowerRepsHaveALowerSpeed() throws {
        let speed = lift(strokes, [2, 2, 2.4, 2.8, 3.2], 5).map { $0.strokeM / $0.durationS }
        try #require(speed.count == 5)
        #expect(speed[4] < 0.75 * speed[1])
    }

    @Test func aSetupWithTheWristTurnedIsNotARep() throws {
        let found = lift(strokes, cycles, 5, setup: 0.4)
        try #require(found.count == 5)
        #expect(found[0].startS > 10.5)
    }

    @Test func aLastPushCutShortIsStillOne() throws {
        let found = lift([Double](repeating: 0.4, count: 7) + [0.16], [Double](repeating: 2.5, count: 7) + [1.6], 8)
        try #require(found.count == 8)
        #expect(found[7].strokeM < 0.6 * found[3].strokeM)
    }

    @Test func nothingWhenItIsNotClear() {
        #expect(lift(strokes, cycles, 2).isEmpty)
        #expect(lift(strokes, cycles, 6).isEmpty)
        #expect(lift([Double](repeating: 0.05, count: 5), cycles, 5).isEmpty)
        #expect(PushMeter().pushes(reps: 5).isEmpty)
    }

    @Test func aLongGapOrClearStartsAgain() {
        var meter = PushMeter()
        var end = 0.0
        for _ in 0..<5 { end = feed(&meter, 2.5, start: end, stroke: 0.4) }
        _ = feed(&meter, 5, start: end + 1)
        #expect(meter.pushes(reps: 5).isEmpty)
        end += 10
        for _ in 0..<5 { end = feed(&meter, 2.5, start: end, stroke: 0.4) }
        _ = feed(&meter, 5, start: end)
        #expect(meter.pushes(reps: 5).count == 5)
        meter.clear()
        #expect(meter.pushes(reps: 5).isEmpty)
    }

    @Test func onlyTheLastThreeMinutesAreKept() throws {
        var meter = PushMeter()
        var end = feed(&meter, 200)
        for _ in 0..<5 { end = feed(&meter, 2.5, start: end, stroke: 0.4) }
        _ = feed(&meter, 8, start: end)
        let found = meter.pushes(reps: 5)
        try #require(found.count == 5)
        #expect(abs(found[0].startS - 201.25) < 0.25)
    }

    @Test func recordedClipsGiveWhatTheReferenceFinds() throws {
        let expected = try #require(try Self.json("expected.json") as? [String: [[Double]]])
        let labels = try #require(try Self.json("labels.json") as? [String: [String: Any]])
        #expect(!expected.isEmpty)
        #expect(Set(expected.keys) == Set(labels.keys))
        for (name, want) in expected {
            let reps = try #require(labels[name]?["reps"] as? Int)
            var meter = PushMeter()
            for row in try Self.clip(name) { meter.add(tS: row[0], x: row[1], y: row[2], z: row[3]) }
            Self.check(meter.pushes(reps: reps).map { [$0.startS, $0.durationS, $0.strokeM] }, want, name)
        }
    }

    /// Core Motion gives g instead of m/s², with every axis the other way round than Android.
    @Test func theAxesOfAnAppleWatchGiveTheSame() throws {
        let expected = try #require(try Self.json("expected.json") as? [String: [[Double]]])
        let recorder = PushRecorder()
        let g = PushRecorder.standardGravity
        recorder.start()
        for row in try Self.clip("back-squat") {
            recorder.add(ns: Int64((row[0] * 1e9).rounded()) + 1_000, x: -row[2] / g, y: -row[1] / g, z: -row[3] / g)
        }
        let reps = try #require((try Self.json("labels.json") as? [String: [String: Any]])?["back-squat"]?["reps"] as? Int)
        let found = recorder.pushes(reps: reps, nowMs: 1_700_000_500_000, nowNs: 500_000_000_000)
        let want = try #require(expected["back-squat"])
        #expect(!want.isEmpty)
        #expect(found.count == want.count)
        for (push, row) in zip(found, want) {
            #expect(abs(push.startMs - (1_700_000_000_000 + Int64(row[0] * 1_000))) <= 1)
            #expect(abs(push.durationS - row[1]) < 1e-6)
            #expect(abs(push.strokeM - row[2]) < 1e-6)
        }
    }

    @Test func aStoppedRecorderTakesNothing() {
        let recorder = PushRecorder()
        recorder.add(ns: 0, x: 0, y: 0, z: 1)
        #expect(recorder.takeSamples() == 0)
        recorder.start()
        recorder.add(ns: 0, x: 0, y: 0, z: 1)
        #expect(recorder.takeSamples() == 1)
        #expect(recorder.takeSamples() == 0)
        recorder.stop()
        recorder.add(ns: 0, x: 0, y: 0, z: 1)
        #expect(recorder.takeSamples() == 0)
    }

    private static func check(_ found: [[Double]], _ want: [[Double]], _ name: String) {
        #expect(found.count == want.count, "\(name)")
        for (a, b) in zip(found, want) {
            for (x, y) in zip(a, b) { #expect(abs(x - y) < 1e-6, "\(name)") }
        }
    }

    private static let samples = (0..<6)
        .reduce(URL(fileURLWithPath: #filePath)) { url, _ in url.deletingLastPathComponent() }
        .appendingPathComponent("tools/samples/push-speed")

    private static func json(_ name: String) throws -> Any {
        try JSONSerialization.jsonObject(with: Data(contentsOf: samples.appendingPathComponent(name)))
    }

    private static func clip(_ name: String) throws -> [[Double]] {
        try String(contentsOf: samples.appendingPathComponent("\(name).csv"), encoding: .utf8)
            .split(whereSeparator: \.isNewline).dropFirst()
            .map { $0.split(separator: ",").compactMap { Double($0) } }
    }
}
