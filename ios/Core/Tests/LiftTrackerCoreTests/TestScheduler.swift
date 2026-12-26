// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
@testable import LiftTrackerCore

/// Time moved by hand: `advance` runs what was planned, in order, at its own time.
@MainActor
final class TestScheduler: Scheduler {
    private(set) var elapsedMs: Int64
    private let wallOffset: Int64
    private var planned: [Planned] = []
    private var count = 0

    init(elapsedMs: Int64 = 1_000_000, nowMs: Int64 = 1_797_955_200_000) {
        self.elapsedMs = elapsedMs
        wallOffset = nowMs - elapsedMs
    }

    var nowMs: Int64 { elapsedMs + wallOffset }

    func after(_ delayMs: Int64, _ action: @escaping @MainActor () -> Void) -> Cancellable {
        count += 1
        let item = Planned(at: elapsedMs + max(0, delayMs), order: count, action: action)
        planned.append(item)
        return item
    }

    func advance(_ ms: Int64) {
        let end = elapsedMs + ms
        while let next = planned.filter({ !$0.cancelled && $0.at <= end }).min(by: { ($0.at, $0.order) < ($1.at, $1.order) }) {
            planned.removeAll { $0 === next || $0.cancelled }
            elapsedMs = max(elapsedMs, next.at)
            next.action()
        }
        elapsedMs = end
    }
}

@MainActor
private final class Planned: Cancellable {
    let at: Int64
    let order: Int
    let action: @MainActor () -> Void
    var cancelled = false

    init(at: Int64, order: Int, action: @escaping @MainActor () -> Void) {
        self.at = at
        self.order = order
        self.action = action
    }

    func cancel() { cancelled = true }
}
