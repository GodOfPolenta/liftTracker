// SPDX-License-Identifier: AGPL-3.0-or-later

/// The 5 s between the tick of the recorded set and the end of everything, in which the set can
/// be unticked (docs/treadmill.md, "One press to end"). The caller checks whose set it is.
@MainActor
public final class SessionEnding {
    public static let graceMs: Int64 = 5_000

    private let scheduler: Scheduler
    private let onPending: @MainActor (Bool) -> Void
    /// Gets the time of the tick, on the monotonic clock.
    private let onDue: @MainActor (_ pressedMs: Int64) -> Void
    private var pending: (ref: SetRef, timer: Cancellable)?

    public init(
        scheduler: Scheduler,
        onPending: @escaping @MainActor (Bool) -> Void,
        onDue: @escaping @MainActor (Int64) -> Void
    ) {
        self.scheduler = scheduler
        self.onPending = onPending
        self.onDue = onDue
    }

    /// A repeated tick of the set already waiting changes nothing.
    public func tick(_ ref: SetRef, pressedMs: Int64) {
        if pending?.ref == ref { return }
        cancel()
        let timer = scheduler.after(Self.graceMs) { [weak self] in
            guard let self else { return }
            self.pending = nil
            self.onPending(false)
            self.onDue(pressedMs)
        }
        pending = (ref, timer)
        onPending(true)
    }

    public func untick(_ ref: SetRef) {
        if pending?.ref == ref { cancel() }
    }

    /// The waiting tick is dropped unless it is of `ref`.
    public func keepOnly(_ ref: SetRef?) {
        if pending?.ref != ref { cancel() }
    }

    public func cancel() {
        guard let current = pending else { return }
        pending = nil
        current.timer.cancel()
        onPending(false)
    }
}
