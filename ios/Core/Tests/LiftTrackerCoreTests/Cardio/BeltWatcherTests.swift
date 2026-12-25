// SPDX-License-Identifier: AGPL-3.0-or-later
import Testing
@testable import LiftTrackerCore

@MainActor
struct BeltWatcherTests {
    private let watcher = BeltWatcher()

    private func at(_ second: Int64, _ speed: Double?, recording: Bool = false, blocked: Bool = false) -> BeltEvent? {
        watcher.update(atMs: second * 1000, speedMps: speed, recording: recording, blocked: blocked)
    }

    @Test func startsAfterThreeSecondsOfMovement() {
        #expect(at(0, 1.0) == nil)
        #expect(at(2, 1.0) == nil)
        #expect(at(3, 0.1) == .start(sinceMs: 0))
    }

    @Test func aStopOrAnUnknownSpeedStartsTheThreeSecondsAgain() {
        _ = at(0, 1.0)
        _ = at(2, 0.05)
        #expect(at(3, 1.0) == nil)
        _ = at(5, nil)
        #expect(at(6, 1.0) == nil)
        #expect(at(8, 1.0) == nil)
        #expect(at(9, 1.0) == .start(sinceMs: 6_000))
    }

    @Test func doesNotStartWhileASessionWaitsToBeSaved() {
        for second in 0...10 { #expect(at(Int64(second), 1.0, blocked: true) == nil) }
    }

    @Test func endsAfter180SecondsStillAtTheLastMovement() {
        watcher.sessionStarted(0)
        _ = at(10, 1.0, recording: true)
        #expect(at(11, 0.0, recording: true) == nil)
        #expect(at(190, 0.0, recording: true) == nil)
        #expect(at(191, 0.0, recording: true) == .end(lastMovedMs: 10_000))
    }

    @Test func aShorterStopStaysInsideTheSession() {
        watcher.sessionStarted(0)
        _ = at(1, 0.0, recording: true)
        _ = at(100, 1.0, recording: true)
        #expect(at(101, 0.0, recording: true) == nil)
        #expect(at(200, 0.0, recording: true) == nil)
    }

    @Test func anUnknownSpeedDoesNotCountAsStill() {
        watcher.sessionStarted(0)
        _ = at(1, 0.0, recording: true)
        _ = at(100, nil, recording: true)
        #expect(at(200, 0.0, recording: true) == nil)
    }

    @Test func aSessionByHandOnABeltThatNeverMovedIsNotEnded() {
        watcher.sessionStarted(nil)
        _ = at(0, 0.0, recording: true)
        #expect(at(1_000, 0.0, recording: true) == nil)
    }

    @Test func notAgainUntilTheBeltHasBeenStillOnce() {
        watcher.sessionStarted(0)
        watcher.sessionClosed()
        for second in 0...10 { #expect(at(Int64(second), 1.0) == nil) }
        _ = at(11, 0.0)
        _ = at(12, 1.0)
        #expect(at(15, 1.0) == .start(sinceMs: 12_000))
    }

    @Test func aNewConnectionCountsAsStill() {
        watcher.sessionClosed()
        watcher.newConnection()
        _ = at(0, 1.0)
        #expect(at(3, 1.0) == .start(sinceMs: 0))
    }
}
