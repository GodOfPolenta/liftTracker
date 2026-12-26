// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Something planned that can still be called off.
@MainActor
public protocol Cancellable: AnyObject {
    func cancel()
}

/// Time for the state machines: the app gives the real one, the tests one they move by hand.
@MainActor
public protocol Scheduler: AnyObject {
    /// Monotonic milliseconds that go on while the device sleeps.
    var elapsedMs: Int64 { get }
    /// Wall clock, Unix time in milliseconds.
    var nowMs: Int64 { get }
    /// Runs `action` once, `delayMs` from now, on the main actor.
    func after(_ delayMs: Int64, _ action: @escaping @MainActor () -> Void) -> Cancellable
}

extension Scheduler {
    /// Runs `action` every `periodMs`, the first time one period from now, until cancelled.
    public func every(_ periodMs: Int64, _ action: @escaping @MainActor () -> Void) -> Cancellable {
        let loop = Loop()
        @MainActor func plan() {
            loop.next = after(periodMs) {
                action()
                if !loop.cancelled { plan() }
            }
        }
        plan()
        return loop
    }
}

@MainActor
private final class Loop: Cancellable {
    var next: Cancellable?
    var cancelled = false

    func cancel() {
        cancelled = true
        next?.cancel()
        next = nil
    }
}
