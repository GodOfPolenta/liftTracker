// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct CardioKindsTests {
    private func recorded(_ kind: MachineKind) -> CardioRecorder {
        let recorder = CardioRecorder(kind)
        recorder.add(MachineReading(atMs: 0, speedMps: 5, cadencePerMin: 0, powerW: 0))
        recorder.add(MachineReading(atMs: 5000, speedMps: 5, cadencePerMin: 80, powerW: 100))
        recorder.add(MachineReading(atMs: 10_000, speedMps: 5, cadencePerMin: 90, powerW: 200))
        return recorder
    }

    private func document(_ kind: MachineKind) -> String {
        let recorder = recorded(kind)
        return CardioJson.encode(CardioSession(
            id: "id", name: "Name", startedAtMs: trainingStartMs, endedAtMs: trainingStartMs + 15_000,
            timeZone: "UTC", machine: nil, summary: recorder.summary(15), samples: recorder.samples(),
            updatedAtMs: trainingStartMs, kind: kind))
    }

    @Test func aBikeSessionHasCadenceAndPowerAndNoColumnWithoutValues() throws {
        let json = document(.bike)
        #expect(json.contains(#""avg_cadence_per_min":85.0,"avg_power_w":100.0,"max_power_w":200.0}"#))
        #expect(json.contains(#""cadence_per_min":[0.0,80.0,90.0],"power_w":[0.0,100.0,200.0]}"#))
        #expect(!json.contains("resistance"))
        let header = try CardioJson.header(json)
        #expect(header.kind == .bike)
        #expect(header.summary.avgCadencePerMin == 85)
        #expect(header.summary.maxPowerW == 200)
    }

    @Test func aTreadmillDocumentDoesNotChangeWhateverTheMachineReports() {
        let json = document(.treadmill)
        #expect(json.contains(#""kind":"treadmill""#))
        #expect(json.contains(#""energy_kcal":null},"samples""#))
        #expect(json.contains(#""hr_bpm":[null,null,null]},"notes""#))
    }

    @Test func anUnknownKindReadsAsTreadmillAndACutSessionKeepsItsKind() throws {
        let sled = document(.rower).replacingOccurrences(of: "\"rower\"", with: "\"sled\"")
        #expect(try CardioJson.header(sled).kind == .treadmill)
        #expect(recorded(.rower).upTo(5000).samples().map(\.powerW) == [0, 100])
    }
}
