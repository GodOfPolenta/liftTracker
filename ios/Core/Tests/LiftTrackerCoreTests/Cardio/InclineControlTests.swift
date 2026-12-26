// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

private func machine(_ min: Double = 0, _ max: Double = 15, _ increment: Double = 0.5) -> InclinationRange {
    InclinationRange(minPercent: min, maxPercent: max, incrementPercent: increment)
}

private func heartRange(_ low: Int = 115, _ high: Int = 135, _ max: Double = 6.0) -> HeartRange {
    HeartRange(lowBpm: low, highBpm: high, maxInclinePercent: max)
}

private struct Command: Equatable {
    let second: Int
    let value: Double

    init(_ second: Int, _ value: Double) {
        self.second = second
        self.value = value
    }
}

/// A treadmill and a runner: the commands are accepted at once and the incline follows.
private final class Rig {
    let control: InclineControl
    var incline: Double?
    var second = 0
    var bpm: Int? = 130
    var speed: Double? = 2.0
    var follows = true

    /// Second and value of every command.
    var commands: [Command] = []

    init(
        _ device: InclinationRange = machine(),
        range: HeartRange = heartRange(120, 140, 10),
        incline: Double? = 0
    ) {
        control = InclineControl(machine: device, range: range)
        self.incline = incline
        control.turnOn(0)
    }

    /// Runs up to and including `until`.
    func run(_ until: Int) {
        while second <= until {
            let input = InclineInput(atMs: Int64(second) * 1000, bpm: bpm, speedMps: speed, inclinePercent: incline)
            if let target = control.tick(input) {
                commands.append(Command(second, target))
                control.commandResult(true)
                if follows { incline = target }
            }
            second += 1
        }
    }
}

/// Steady in the range for 100 s, then the reading collapses.
private func collapsed(_ to: Int = 95) -> Rig {
    let rig = Rig()
    rig.bpm = 135
    rig.run(100)
    rig.bpm = to
    return rig
}

@MainActor
struct InclineControlTests {

    @Test func inTheRangeNothingHappens() {
        let rig = Rig()
        rig.run(600)
        #expect(rig.commands.isEmpty)
        #expect(rig.control.status == .holding)
    }

    @Test func offItAsksForNothing() {
        let rig = Rig(incline: 14.0)
        rig.control.turnOff()
        rig.bpm = 190
        rig.run(100)
        #expect(rig.commands.isEmpty)
        #expect(rig.control.status == .off)
        #expect(rig.control.offReason == nil)
    }

    @Test func aboveTheHighestAllowedItGoesToTheHighestAllowedAtOnce() {
        let rig = Rig(incline: 14.0)
        rig.run(10)
        #expect(rig.commands == [Command(0, 10.0)])
    }

    @Test func theMachineMaximumCapsTheHighestAllowed() {
        let rig = Rig(machine(0.0, 8.0, 1.0), incline: 9.0)
        rig.run(0)
        #expect(rig.commands == [Command(0, 8.0)])
    }

    @Test func farAboveTheRangeItGoesDown2StepsEvery20Seconds() {
        let rig = Rig(incline: 8.0)
        rig.bpm = 151
        rig.run(40)
        #expect(rig.commands == [Command(0, 6.0), Command(20, 4.0), Command(40, 2.0)])
    }

    @Test func aboveTheRangeItGoesDown1StepEvery30Seconds() {
        let rig = Rig(incline: 8.0)
        rig.bpm = 150
        rig.run(60)
        #expect(rig.commands == [Command(0, 7.0), Command(30, 6.0), Command(60, 5.0)])
    }

    @Test func aboveTheRangeButAlreadyFallingItWaits() {
        let rig = Rig(incline: 8.0)
        for second in 0...60 {
            rig.bpm = 200 - second
            rig.run(second)
        }
        // The first one without a trend yet, then nothing while the fall is seen.
        #expect(rig.commands == [Command(0, 6.0), Command(20, 4.0), Command(40, 2.0)])
    }

    @Test func belowTheRangeItGoesUp1Step60SecondsAfterTurningOn() {
        let rig = Rig()
        rig.bpm = 100
        rig.run(59)
        #expect(rig.commands.isEmpty)
        rig.run(180)
        #expect(rig.commands == [Command(60, 1.0), Command(120, 2.0), Command(180, 3.0)])
    }

    @Test func belowTheRangeButAlreadyRisingItWaits() {
        let rig = Rig()
        for second in 0...100 {
            rig.bpm = 60 + second / 2
            rig.run(second)
        }
        #expect(rig.commands.isEmpty)
    }

    @Test func itDoesNotRaiseWithout30SecondsOfHistory() {
        let rig = Rig()
        rig.bpm = nil
        rig.run(100)
        rig.bpm = 100
        rig.run(130)
        #expect(rig.commands.isEmpty)
    }

    @Test func withoutHeartRateItHoldsAndTheTimesStartAgain() {
        let rig = Rig()
        rig.bpm = 100
        rig.run(50)
        rig.bpm = nil
        rig.run(200)
        #expect(rig.control.status == .waitingHeartRate)
        #expect(rig.commands.isEmpty)
        rig.bpm = 100
        rig.run(260)
        #expect(rig.commands.isEmpty)
        rig.run(261)
        #expect(rig.commands == [Command(261, 1.0)])
        #expect(rig.control.isOn)
    }

    @Test func withTheBeltStillOrUnknownItHolds() {
        for speed: Double? in [0.0, nil] {
            let rig = Rig(incline: 14.0)
            rig.speed = speed
            rig.bpm = 190
            rig.run(100)
            #expect(rig.commands.isEmpty)
            #expect(rig.control.status == .beltStill)
            rig.speed = 1.0
            rig.run(101)
            // Above the highest allowed has no waiting time.
            #expect(rig.commands == [Command(101, 10.0)])
        }
    }

    @Test func withoutAReportedInclineItAsksForNothing() {
        let rig = Rig(incline: nil)
        rig.bpm = 190
        rig.run(100)
        #expect(rig.commands.isEmpty)
        #expect(rig.control.status == .waitingIncline)
    }

    @Test func itNeverGoesBelowZeroOrTheMachineMinimum() {
        let rig = Rig(machine(-3.0, 15.0, 1.0), incline: 1.0)
        rig.bpm = 190
        rig.run(200)
        #expect(rig.commands == [Command(0, 0.0)])

        let high = Rig(machine(2.0, 15.0, 1.0), incline: 3.0)
        high.bpm = 190
        high.run(200)
        #expect(high.commands == [Command(0, 2.0)])
    }

    @Test func loweringFromADeclineNeverRaises() {
        let rig = Rig(machine(-3.0, 15.0, 1.0), incline: -2.0)
        rig.bpm = 190
        rig.run(200)
        #expect(rig.commands.isEmpty)
    }

    @Test func aStepIs1PercentRoundedToTheIncrementAtLeastOneIncrement() {
        for (increment, expected) in [(0.5, 7.0), (0.3, 7.2), (2.0, 6.0), (0.1, 7.0)] {
            let rig = Rig(machine(0, 15, increment), incline: 8.0)
            rig.bpm = 145
            rig.run(0)
            #expect(rig.commands == [Command(0, expected)], "increment \(increment)")
        }
    }

    @Test func theHighestAllowedIsRoundedDownToTheIncrement() {
        let rig = Rig(machine(0.0, 15.0, 2.0), range: heartRange(120, 140, 5.0), incline: 8.0)
        rig.run(0)
        #expect(rig.commands == [Command(0, 4.0)])
    }

    @Test func aChangeOnTheConsoleBeforeAnyCommandTurnsItOff() {
        let rig = Rig(incline: 5.0)
        rig.run(10)
        rig.incline = 6.0
        rig.run(40)
        // Still moving when it was turned on: where it settled counts.
        #expect(rig.control.isOn)
        rig.incline = 12.0
        rig.run(41)
        #expect(rig.control.offReason == .manualChange)
        #expect(rig.commands.isEmpty)
    }

    @Test func aChangeOnTheConsoleTurnsItOff20SecondsAfterTheCommand() {
        let rig = Rig(incline: 8.0)
        rig.bpm = 145
        rig.run(0)
        rig.bpm = 130
        rig.run(5)
        rig.incline = 12.0
        rig.run(19)
        #expect(rig.control.isOn)
        rig.run(100)
        #expect(!rig.control.isOn)
        #expect(rig.control.offReason == .manualChange)
        #expect(rig.commands.count == 1)
    }

    @Test func loweringTheHighestAllowedAppliesAtOnce() {
        let rig = Rig(incline: 8.0)
        rig.bpm = 145
        rig.run(0)
        rig.bpm = 130
        rig.control.range = HeartRange(maxInclinePercent: 5.0)
        rig.run(1)
        #expect(rig.commands == [Command(0, 7.0), Command(1, 5.0)])
    }

    @Test func aDifferenceWithinHalfAPercentIsNoChange() {
        let rig = Rig(incline: 8.0)
        rig.bpm = 145
        rig.run(0)
        rig.bpm = 130
        rig.incline = 7.5
        rig.run(100)
        #expect(rig.control.isOn)
    }

    @Test func withACoarseMachineTheToleranceIsHalfAStep() {
        let rig = Rig(machine(0.0, 15.0, 2.0), incline: 8.0)
        rig.bpm = 145
        rig.run(0)
        rig.bpm = 130
        rig.incline = 7.0
        rig.run(100)
        #expect(rig.control.isOn)
    }

    @Test func aSlowMotorThatArrivesWithin20SecondsIsNoChange() {
        let rig = Rig(incline: 8.0)
        rig.follows = false
        rig.bpm = 151
        rig.run(0)
        rig.bpm = 130
        for second in 1...19 {
            rig.incline = second < 19 ? 8.0 - Double(second) * 0.1 : 6.0
            rig.run(second)
        }
        rig.run(100)
        #expect(rig.control.isOn)
    }

    @Test func aRefusedCommandTurnsItOff() {
        let control = InclineControl(machine: machine(), range: heartRange(120, 140, 10))
        control.turnOn(0)
        func input(_ atMs: Int64, _ incline: Double) -> InclineInput {
            InclineInput(atMs: atMs, bpm: 145, speedMps: 2.0, inclinePercent: incline)
        }
        #expect(control.tick(input(0, 8.0)) == 7.0)
        #expect(control.tick(input(40_000, 7.0)) == nil, "nothing while unanswered")
        control.commandResult(false)
        #expect(control.offReason == .commandFailed)
        #expect(control.tick(input(80_000, 7.0)) == nil)
    }

    @Test func statusSaysWhatItIsDoing() {
        let rig = Rig(incline: 8.0)
        rig.follows = false
        rig.bpm = 145
        rig.run(1)
        #expect(rig.control.status == .lowering)
        rig.incline = 7.0
        rig.run(2)
        #expect(rig.control.status == .holding)
    }

    @Test func aRunnerWhoseHeartFollowsTheInclineWithALagSettlesInTheRange() {
        for (rest, perPercent) in [(105.0, 4.0), (100, 6.0), (150, -0.0), (128, 3.0), (60, 2.0)] {
            let max = 10.0
            let rig = Rig(range: heartRange(120, 140, max), incline: rest >= 140 ? 8.0 : 0.0)
            var heart = rest + perPercent * (rig.incline ?? 0)
            let smoothing = 1 - exp(-1.0 / 60)
            for second in 0...3600 {
                heart += (rest + perPercent * (rig.incline ?? 0) - heart) * smoothing
                rig.bpm = Int(heart)
                rig.run(second)
            }
            let values = rig.commands.map(\.value)
            #expect(values.allSatisfy { (0.0...max).contains($0) }, "\(rest): \(values)")
            let directions = zip(values, values.dropFirst()).map { $1 > $0 ? 1 : ($1 < $0 ? -1 : 0) }
            let reversals = zip(directions, directions.dropFirst()).filter { $0 != $1 }.count
            #expect(reversals <= 3, "\(rest): \(reversals) reversals in \(values)")
            #expect(rig.control.isOn)
            // Settled: nothing changed in the last 20 minutes.
            #expect(!rig.commands.contains { $0.second > 2400 }, "\(rest): \(rig.commands)")
            let reachable = rest + perPercent * max >= 120 && rest <= 140
            if reachable { #expect((118.0...142.0).contains(heart), "\(rest): ended at \(heart)") }
        }
    }

    @Test func aReadingThatCollapsesNeverRaises() {
        let rig = collapsed()
        rig.run(1000)
        #expect(rig.commands.isEmpty)
        #expect(rig.control.status == .heartRateFell)
    }

    @Test func aCollapseFromAnywhereInTheRangeNeverRaisesNotEvenOnce() {
        for from in 131...150 {
            for to in 100...(from - 16) {
                let rig = Rig(range: heartRange(130, 150, 10.0))
                rig.bpm = from
                rig.run(100)
                rig.bpm = to
                rig.run(500)
                #expect(rig.commands.isEmpty, "\(from) to \(to)")
            }
        }
    }

    @Test func aReadingThatComesBackMuchLowerAfterAGapIsAFallToo() {
        let rig = Rig()
        rig.bpm = 135
        rig.run(100)
        rig.bpm = nil
        rig.run(400)
        rig.bpm = 95
        rig.run(1300)
        #expect(rig.commands.isEmpty)
        #expect(rig.control.status == .heartRateFell)
    }

    @Test func aFallIsOverOnceTheReadingIsBackWithin10Bpm() {
        let rig = Rig(range: heartRange(130, 150, 10.0))
        rig.bpm = 148
        rig.run(100)
        rig.bpm = 100
        rig.run(200)
        #expect(rig.commands.isEmpty)
        // 8 below what it fell from: over. A minute later 128 is no new fall.
        rig.bpm = 140
        rig.run(300)
        rig.bpm = 128
        rig.run(500)
        #expect(!rig.commands.isEmpty)
    }

    @Test func offAndOnAgainAllowsRaisingAfterAFall() {
        let rig = collapsed()
        rig.run(300)
        rig.control.turnOff()
        rig.control.turnOn(Int64(rig.second) * 1000)
        rig.run(400)
        #expect(rig.commands == [Command(361, 1.0)])
    }

    @Test func aBeltThatWasStillEndsTheDoubt() {
        let rig = collapsed()
        rig.run(300)
        rig.speed = 0.0
        rig.run(305)
        rig.speed = 2.0
        rig.run(400)
        #expect(rig.commands == [Command(366, 1.0)])
    }

    @Test func moreThan30BpmBelowTheRangeItDoesNotRaise() {
        let far = Rig()
        far.bpm = 89
        far.run(900)
        #expect(far.commands.isEmpty)
        #expect(far.control.status == .heartRateTooLow)

        let near = Rig()
        near.bpm = 91
        near.run(60)
        #expect(near.commands == [Command(60, 1.0)])
    }

    @Test func aFallAfterSlowingDownIsRealAndRaisesAgainAfter120Seconds() {
        let rig = Rig()
        rig.bpm = 135
        rig.run(100)
        rig.speed = 1.9
        rig.bpm = 105
        rig.run(220)
        #expect(rig.commands.isEmpty)
        #expect(rig.control.status == .holding)
        rig.run(221)
        #expect(rig.commands == [Command(221, 1.0)])
    }

    @Test func smallSlowdownsAddUp() {
        let rig = Rig()
        rig.bpm = 135
        rig.run(100)
        rig.speed = 1.95
        rig.run(101)
        rig.speed = 1.9
        rig.bpm = 105
        rig.run(222)
        #expect(rig.commands == [Command(222, 1.0)])
    }

    @Test func aFallAfterItsOwnLoweringIsReal() {
        let rig = Rig(incline: 8.0)
        rig.bpm = 145
        rig.run(0)
        rig.bpm = 105
        rig.run(120)
        #expect(rig.commands == [Command(0, 7.0)])
        rig.run(121)
        #expect(rig.commands == [Command(0, 7.0), Command(121, 8.0)])
    }

    @Test func aSlowDriftDownStillRaises() {
        let rig = Rig()
        for second in 0...360 {
            rig.bpm = 130 - second / 12
            rig.run(second)
        }
        #expect(rig.commands.count >= 3)
    }

    @Test func inDoubtItStillLowers() {
        let rig = Rig(incline: 8.0)
        rig.bpm = 135
        rig.run(100)
        rig.bpm = 115
        rig.run(200)
        #expect(rig.control.status == .heartRateFell)
        rig.control.range = heartRange(80, 110, 10.0)
        rig.run(201)
        #expect(rig.commands == [Command(201, 7.0)])
    }

    @Test func aFallIsSaidRatherThanAReadingTooLow() {
        let rig = collapsed(80)
        rig.run(300)
        #expect(rig.control.status == .heartRateFell)
    }
}
