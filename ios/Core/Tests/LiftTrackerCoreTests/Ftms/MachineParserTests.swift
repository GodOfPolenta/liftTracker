// SPDX-License-Identifier: AGPL-3.0-or-later
import Testing
@testable import LiftTrackerCore

private func u16(_ value: Int) -> [UInt8] { [UInt8(value & 0xFF), UInt8((value >> 8) & 0xFF)] }
private func u24(_ value: Int) -> [UInt8] { u16(value) + [UInt8((value >> 16) & 0xFF)] }
private func join(_ parts: [UInt8]...) -> [UInt8] { parts.flatMap { $0 } }

private let kmh36 = 3600
private let speed36 = Double(kmh36) * 0.01 * (1 / 3.6)

// Energy 100 kcal, 500 per hour, 8 per minute; 140 bpm; 7.5 MET; 60 s elapsed, 120 s left.
private let effort = join(u16(100), u16(500), [8, 140, 75], u16(60), u16(120))

private extension MachineData {
    func withEffort() -> MachineData {
        var d = self
        d.totalEnergyKcal = 100
        d.energyPerHourKcal = 500
        d.energyPerMinuteKcal = 8
        d.heartRateBpm = 140
        d.metabolicEquivalent = 75 * 0.1
        d.elapsedTimeS = 60
        d.remainingTimeS = 120
        return d
    }
}

struct MachineParserTests {
    private func expectShort<T>(_ parse: ([UInt8]) throws -> T, _ value: [UInt8]) {
        #expect(throws: MalformedFtmsData.self) { _ = try parse(Array(value.dropLast())) }
    }

    @Test func aBikeMessageWithEveryFieldAndBothResistanceSizes() throws {
        func message(_ resistance: [UInt8]) -> [UInt8] {
            let start = join(u16(0x1FFE), u16(kmh36), u16(kmh36), u16(161), u16(150))
            return join(start, u24(70_000), resistance, u16(210), u16(200), effort)
        }
        let expected = MachineData(
            speedMps: speed36, averageSpeedMps: speed36, totalDistanceM: 70_000, powerOutputW: 210,
            cadencePerMin: 80.5, resistanceLevel: 12
        ).withEffort()

        #expect(try BikeData.parse(message(u16(12))) == expected)
        #expect(try BikeData.parse(message([12])) == expected)
        #expect(try BikeData.parse(join(message(u16(12)), [0, 0, 0])) == expected)
        expectShort(BikeData.parse, message([12]))
    }

    @Test func aBikeMessageWithOnlyTheSpeedAndWithNothing() throws {
        #expect(try BikeData.parse(join(u16(0), u16(kmh36))) == MachineData(speedMps: speed36))
        #expect(try BikeData.parse(u16(1)) == MachineData())
        expectShort(BikeData.parse, join(u16(0), u16(kmh36)))
    }

    @Test func anEllipticalHas24FlagBitsAndBothResistanceSizes() throws {
        func message(_ resistance: [UInt8]) -> [UInt8] {
            let start = join(u24(0xFFFE), u16(kmh36), u16(kmh36), u24(1000), u16(120), u16(110))
            let climb = join(u16(300), u16(20), u16(5), u16(35), u16(-10 & 0xFFFF))
            return join(start, climb, resistance, u16(150), u16(140), effort)
        }
        let expected = MachineData(
            speedMps: speed36, averageSpeedMps: speed36, totalDistanceM: 1000,
            inclinationPercent: 35 * 0.1, rampAngleDeg: -10 * 0.1,
            positiveElevationGainM: 20, negativeElevationGainM: 5, powerOutputW: 150,
            cadencePerMin: 120, resistanceLevel: 8
        ).withEffort()

        // Two bytes are in tenths, one byte is taken as it is.
        #expect(try EllipticalData.parse(message(u16(80))) == expected)
        #expect(try EllipticalData.parse(message([8])) == expected)
        expectShort(EllipticalData.parse, message([8]))
        #expect(try EllipticalData.parse(u24(1)) == MachineData())
        // Bit 15 is only the direction.
        #expect(try EllipticalData.parse(u24(0x8001)) == MachineData())
    }

    @Test func aRowerMessageWithEveryFieldAndThePaceAsASpeed() throws {
        func message(_ resistance: [UInt8]) -> [UInt8] {
            let start = join(u16(0x1FFE), [52], u16(300), [50], u24(2000), u16(125), u16(130))
            return join(start, u16(180), u16(170), resistance, effort)
        }
        let expected = MachineData(
            speedMps: 4, averageSpeedMps: 500.0 / 130, totalDistanceM: 2000, powerOutputW: 180,
            cadencePerMin: 26, resistanceLevel: 6
        ).withEffort()

        #expect(try RowerData.parse(message(u16(6))) == expected)
        #expect(try RowerData.parse(message([6])) == expected)
        expectShort(RowerData.parse, message([6]))
    }

    @Test func aRowerThatStandsHasASpeedOf0() throws {
        #expect(try RowerData.parse(join(u16(0x09), u16(0))) == MachineData(speedMps: 0))
        #expect(try RowerData.parse(join(u16(0x09), u16(0xFFFF))) == MachineData(speedMps: 0))
        expectShort(RowerData.parse, join(u16(0x09), u16(125)))
    }

    @Test func stepAndStairClimbers() throws {
        let expected = MachineData(positiveElevationGainM: 9, cadencePerMin: 62).withEffort()
        let step = join(u16(0x01FE), u16(3), u16(60), u16(62), u16(58), u16(9), effort)
        #expect(try StepClimberData.parse(step) == expected)
        #expect(try StepClimberData.parse(join(u16(0), u16(3), u16(60))) == MachineData())
        #expect(try StepClimberData.parse(u16(1)) == MachineData())
        expectShort(StepClimberData.parse, step)

        let stair = join(u16(0x03FE), u16(3), u16(62), u16(58), u16(9), u16(40), effort)
        #expect(try StairClimberData.parse(stair) == expected)
        #expect(try StairClimberData.parse(join(u16(0), u16(3))) == MachineData())
        #expect(try StairClimberData.parse(u16(1)) == MachineData())
        expectShort(StairClimberData.parse, stair)
    }

    @Test func theAdvertisedTypeIsReadFromEitherByte() {
        #expect(FtmsDataCharacteristic.advertisedKinds([1, 0x20, 0]) == [.bike])
        #expect(FtmsDataCharacteristic.advertisedKinds([1, 0, 0x20]) == [.bike])
        #expect(FtmsDataCharacteristic.advertisedKinds([1, 0x10]) == [.rower])
        #expect(FtmsDataCharacteristic.advertisedKinds([1, 0x04, 0]) == [.climber])
        #expect(FtmsDataCharacteristic.advertisedKinds([1, 0x08, 0]) == [.climber])
        #expect(FtmsDataCharacteristic.advertisedKinds([1, 0x22, 0]) == [.elliptical, .bike])
        #expect(FtmsDataCharacteristic.advertisedKinds([1]) == [])
        #expect(FtmsDataCharacteristic.advertisedKinds(nil) == [])
    }

    @Test func theAdvertisedKindDecidesElseTheOrderWithTheBikeLast() {
        let both: Set = [Ftms.indoorBikeData, Ftms.rowerData]
        #expect(FtmsDataCharacteristic.choose(advertised: [], present: both) == .rower)
        #expect(FtmsDataCharacteristic.choose(advertised: [.bike], present: both) == .bike)
        // Advertised, but without its characteristic.
        #expect(FtmsDataCharacteristic.choose(advertised: [.elliptical], present: both) == .rower)
        #expect(FtmsDataCharacteristic.choose(
            advertised: [.climber], present: both.union([Ftms.stairClimberData])) == .stairClimber)
        #expect(FtmsDataCharacteristic.choose(advertised: [.bike], present: []) == nil)
    }

    @Test func theResistanceRangeAndOnePress() throws {
        let sixteen = try ResistanceRange.parse(join(u16(10), u16(160), u16(10)))
        #expect(sixteen == ResistanceRange(min: 1, max: 16, increment: 1))
        #expect(sixteen.usable != nil)
        #expect(ResistanceRange(min: 1, max: 1, increment: 1).usable == nil)
        #expect(ResistanceRange(min: 1, max: 16, increment: 0).usable == nil)
        #expect(throws: MalformedFtmsData.self) { try ResistanceRange.parse([10, 0, 160, 0, 10]) }

        #expect(nextLevel(sixteen, reported: 4, lastAccepted: 9, up: true) == 5)
        #expect(nextLevel(sixteen, reported: nil, lastAccepted: 9, up: false) == 8)
        #expect(nextLevel(sixteen, reported: nil, lastAccepted: nil, up: true) == 1)
        #expect(nextLevel(sixteen, reported: 16, lastAccepted: nil, up: true) == 16)
        #expect(nextLevel(sixteen, reported: 1, lastAccepted: nil, up: false) == 1)
        let hundred = ResistanceRange(min: 0, max: 100, increment: 1)
        #expect(nextLevel(hundred, reported: 40, lastAccepted: nil, up: true) == 45)
        // A twentieth of 70 is 3.5: down to a multiple of the machine's step.
        let seventy = ResistanceRange(min: 0, max: 70, increment: 2)
        #expect(nextLevel(seventy, reported: 10, lastAccepted: nil, up: true) == 12)
        let halves = ResistanceRange(min: 0, max: 10, increment: 0.5)
        #expect(nextLevel(halves, reported: 1, lastAccepted: nil, up: true) == 2)
    }

    @Test func aLevelReportedTenTimesTooHigh() {
        let range = ResistanceRange(min: 1, max: 16, increment: 1)
        #expect(scaledLevel(80, range) == 8)
        #expect(scaledLevel(16, range) == 16)
        #expect(scaledLevel(500, range) == 500)
        #expect(scaledLevel(80, nil) == 80)
    }

    @Test func theResistanceCommand() {
        #expect(ControlPoint.setTargetResistance(8) == [0x04, 0x50, 0x00])
        #expect(ControlPoint.setTargetResistance(-1) == [0x04, 0xF6, 0xFF])
        #expect(ControlPoint.setTargetResistance(4000) == nil)
    }

    @Test func cyclingPowerWithAndWithoutTheCrank() throws {
        let start = join(u16(0x35), u16(250), [1], u16(2), u24(3), u24(4))
        let all = join(start, u16(500), u16(2048))
        #expect(try CyclingPowerMeasurement.parse(all)
            == CyclingPowerMeasurement(powerW: 250, crank: CrankRevolutions(turns: 500, time: 2048)))
        #expect(try CyclingPowerMeasurement.parse(join(u16(0), u16(0xFFFB)))
            == CyclingPowerMeasurement(powerW: -5, crank: nil))
        expectShort(CyclingPowerMeasurement.parse, all)
    }

    @Test func cyclingSpeedAndCadence() throws {
        let all = join([3], u24(1), u24(2), u16(500), u16(2048))
        #expect(try CscMeasurement.parse(all) == CscMeasurement(crank: CrankRevolutions(turns: 500, time: 2048)))
        #expect(try CscMeasurement.parse(join([1], u24(1), u24(2))) == CscMeasurement(crank: nil))
        expectShort(CscMeasurement.parse, all)
    }

    @Test func cadenceFromTheCountersHeldFor3SecondsAndThen0() {
        var crank = CrankCadence()
        #expect(crank.update(CrankRevolutions(turns: 10, time: 1000), atMs: 0) == nil)
        #expect(crank.update(CrankRevolutions(turns: 11, time: 2024), atMs: 1000) == 60)
        #expect(crank.update(CrankRevolutions(turns: 11, time: 2024), atMs: 3999) == 60)
        #expect(crank.update(CrankRevolutions(turns: 11, time: 2024), atMs: 4000) == 0)
        #expect(crank.update(CrankRevolutions(turns: 13, time: 3048), atMs: 5000) == 120)
        // Faster than anyone pedals: dropped.
        #expect(crank.update(CrankRevolutions(turns: 23, time: 3148), atMs: 6000) == 120)
    }

    @Test func theCrankCountersWrap() {
        var crank = CrankCadence()
        _ = crank.update(CrankRevolutions(turns: 65535, time: 65000), atMs: 0)
        #expect(crank.update(CrankRevolutions(turns: 2, time: (65000 + 2048) % 65536), atMs: 2000) == 90)
    }
}
