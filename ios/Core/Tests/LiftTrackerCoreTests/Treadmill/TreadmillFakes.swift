// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
@testable import LiftTrackerCore

let workoutId = "0190b3a0-0000-7000-8000-000000000001"
let setId = "0190b3a0-0000-7000-8000-000000000002"
let otherSetId = "0190b3a0-0000-7000-8000-000000000003"
let trainingStartMs: Int64 = 1_797_933_600_000 // 2026-12-22T10:00:00Z

@MainActor
func treadmillTime() -> TestScheduler { TestScheduler(elapsedMs: 0, nowMs: trainingStartMs) }

func temporaryFolder() -> URL {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("lifttracker-\(UUID().uuidString)")
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder
}

@MainActor
final class NoCommand: Cancellable {
    func cancel() {}
}

/// A machine that answers at once, or after 5 s without an answer, like the real client.
@MainActor
final class FakeControl: TreadmillControl {
    let inclinationRange: InclinationRange? = InclinationRange(minPercent: 0, maxPercent: 15, incrementPercent: 0.5)
    private let time: Scheduler
    var incline = 0.0
    var accepts = true
    var answers = true
    var stops = 0
    var starts = 0
    var commands: [Double] = []

    init(_ time: Scheduler) { self.time = time }

    func setIncline(_ percent: Double, completion: @escaping @MainActor (Bool) -> Void) -> Cancellable {
        commands.append(percent)
        if accepts { incline = percent }
        return answer(completion)
    }

    func stopBelt(completion: @escaping @MainActor (Bool) -> Void) -> Cancellable {
        stops += 1
        return answer(completion)
    }

    func startBelt(completion: @escaping @MainActor (Bool) -> Void) -> Cancellable {
        starts += 1
        return answer(completion)
    }

    private func answer(_ completion: @escaping @MainActor (Bool) -> Void) -> Cancellable {
        if !answers { return time.after(FtmsControlClient.timeoutMs) { completion(false) } }
        completion(accepts)
        return NoCommand()
    }
}

@MainActor
final class FakeLink: TreadmillLink {
    let id: String? = "treadmill"
    let name: String? = "Treadmill"
    var control: TreadmillControl?
    private let time: Scheduler
    var reachable = true
    var timeouts = 0
    var opens = 0
    var closes = 0

    private var connected: (@MainActor () -> Void)?
    private var data: (@MainActor (TreadmillData) -> Void)?
    private var closed: (@MainActor (Bool) -> Void)?
    /// The callbacks of every attempt, to play one that comes too late.
    var past: [(connected: @MainActor () -> Void, data: @MainActor (TreadmillData) -> Void,
                closed: @MainActor (Bool) -> Void)] = []

    init(_ time: Scheduler, control: TreadmillControl? = nil) {
        self.time = time
        self.control = control
    }

    func open(
        onConnected: @escaping @MainActor () -> Void,
        onData: @escaping @MainActor (TreadmillData) -> Void,
        onClosed: @escaping @MainActor (Bool) -> Void
    ) {
        opens += 1
        past.append((onConnected, onData, onClosed))
        if timeouts > 0 {
            timeouts -= 1
            _ = time.after(1) { onClosed(true) }
            return
        }
        if !reachable {
            onClosed(true)
            return
        }
        data = onData
        closed = onClosed
        onConnected()
    }

    func close() {
        closes += 1
        data = nil
        closed = nil
    }

    func send(_ value: TreadmillData) { data?(value) }

    func drop() {
        let call = closed
        data = nil
        closed = nil
        call?(false)
    }
}
