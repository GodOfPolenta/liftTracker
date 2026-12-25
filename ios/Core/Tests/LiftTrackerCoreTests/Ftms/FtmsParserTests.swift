// SPDX-License-Identifier: AGPL-3.0-or-later
import Testing
@testable import LiftTrackerCore

private let tolerance = 1e-9

@MainActor
struct FtmsParserTests {
    @Test func speedOnlyFlagsZero() throws {
        // flags 0x0000, speed 1000 = 10.00 km/h
        let data = try TreadmillData.parse([0x00, 0x00, 0xE8, 0x03])
        #expect(abs(try #require(data.speedMps) - 10.0 / 3.6) < tolerance)
        #expect(data.totalDistanceM == nil)
    }

    @Test func moreDataBitMeansNoSpeed() throws {
        #expect(try TreadmillData.parse([0x01, 0x00]).speedMps == nil)
    }

    @Test func speedDistanceInclinationEnergyAndElapsedTime() throws {
        // flags: total distance (bit 2), inclination (3), expended energy (7), elapsed time (10)
        let flags = (1 << 2) | (1 << 3) | (1 << 7) | (1 << 10)
        let data = try TreadmillData.parse([
            UInt8(flags & 0xFF), UInt8(flags >> 8),
            0x2C, 0x01, // speed 300 = 3.00 km/h
            0x10, 0x27, 0x00, // distance 10000 m
            0xEC, 0xFF, // inclination -20 = -2.0 %
            0x05, 0x00, // ramp angle 0.5 deg
            0x64, 0x00, // total energy 100 kcal
            0xFF, 0xFF, // per hour: not available
            0xFF, // per minute: not available
            0x3C, 0x00, // elapsed 60 s
        ])
        #expect(abs(try #require(data.speedMps) - 3.0 / 3.6) < tolerance)
        #expect(data.totalDistanceM == 10000)
        #expect(abs(try #require(data.inclinationPercent) - -2.0) < tolerance)
        #expect(abs(try #require(data.rampAngleDeg) - 0.5) < tolerance)
        #expect(data.totalEnergyKcal == 100)
        #expect(data.elapsedTimeS == 60)
    }

    @Test func truncatedValueIsRejected() {
        #expect(throws: MalformedFtmsData.self) { try TreadmillData.parse([0x04, 0x00, 0x2C, 0x01, 0x10]) }
    }

    @Test func machineFeatures() throws {
        // features: total distance (2), inclination (3), elapsed time (12); targets: speed (0), inclination (1)
        let f = (1 << 2) | (1 << 3) | (1 << 12)
        let features = try MachineFeatures.parse([UInt8(f & 0xFF), UInt8((f >> 8) & 0xFF), 0, 0, 0x03, 0, 0, 0])
        #expect(features.features == [.totalDistance, .inclination, .elapsedTime])
        #expect(features.targetSettings == [.speed, .inclination])
    }

    @Test func speedAndInclinationRanges() throws {
        let speed = try SpeedRange.parse([0x64, 0x00, 0x40, 0x06, 0x0A, 0x00])
        #expect(abs(speed.minMps - 1.0 / 3.6) < tolerance)
        #expect(abs(speed.maxMps - 16.0 / 3.6) < tolerance)
        let incline = try InclinationRange.parse([0x00, 0x00, 0x96, 0x00, 0x0A, 0x00])
        #expect(abs(incline.maxPercent - 15.0) < tolerance)
        #expect(abs(incline.incrementPercent - 1.0) < tolerance)
    }

    @Test func knownNamesAndHex() {
        #expect(Ftms.nameOf(Ftms.treadmillData) == "Treadmill Data")
        #expect(Ftms.nameOf("4ff20001-c796-44ac-b4b4-f42325e1e2ac") == nil)
        #expect(ftmsHex([0x01, 0xAB, 0xFF]) == "01 ab ff")
    }

    @Test func requestsAreEncodedLittleEndian() {
        #expect(ControlPoint.requestControl() == [0x00])
        // 10 km/h = 1000 = 0x03e8
        #expect(ControlPoint.setTargetSpeed(10.0 / 3.6) == [0x02, 0xE8, 0x03])
        // -1.5 % = -15 = 0xfff1
        #expect(ControlPoint.setTargetInclination(-1.5) == [0x03, 0xF1, 0xFF])
        #expect(ControlPoint.stop() == [0x08, 0x01])
        #expect(ControlPoint.setTargetInclination(.nan) == nil)
    }

    @Test func responsesAreParsed() {
        #expect(ControlPointResponse.parse([0x80, 0x02, 0x01])
            == ControlPointResponse(requestOp: ControlPoint.opSetTargetSpeed, result: .success))
        #expect(ControlPointResponse.parse([0x80, 0x00, 0x05])?.result == .controlNotPermitted)
        #expect(ControlPointResponse.parse([0x02, 0x00]) == nil)
    }

    @Test func speedVariantsEncode4_1KmPerH() {
        #expect(SpeedEncoding.standard.encode(4.1) == [0x02, 0x9A, 0x01])
        #expect(SpeedEncoding.tenthsU16.encode(4.1) == [0x02, 0x29, 0x00])
        #expect(SpeedEncoding.tenthsU8.encode(4.1) == [0x02, 0x29])
        #expect(SpeedEncoding.hundredthsBigEndian.encode(4.1) == [0x02, 0x01, 0x9A])
        #expect(ControlPoint.setTargetSpeed(4.1 / 3.6) == SpeedEncoding.standard.encode(4.1))
    }
}
