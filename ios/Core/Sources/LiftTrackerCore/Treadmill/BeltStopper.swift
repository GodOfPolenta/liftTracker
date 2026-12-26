// SPDX-License-Identifier: AGPL-3.0-or-later

/// Tells the runner that the belt may not have stopped, and takes it back.
@MainActor
public protocol BeltWarningSink: AnyObject {
    func warn()
    /// A stop was just sent: warn after `ms` unless `clear` or `warn` comes first, so that the warning
    /// comes also when the app is suspended before the check is over.
    func expect(inMs ms: Int64)
    /// Takes back the warning, also one still expected.
    func clear()
}

@MainActor
public final class NoBeltWarning: BeltWarningSink {
    public init() {}
    public func warn() {}
    public func expect(inMs ms: Int64) {}
    public func clear() {}
}

/// Stops the belt and does not believe it until the speed says so (docs/treadmill.md,
/// "One press to end"). `check` and `send` are two steps so that the caller can end its
/// session in between while the link is still held for the check.
@MainActor
public final class BeltStopper {
    public static let stillLimitMs: Int64 = 15_000
    /// From sending the stop to the warning expected: the answer, the check and a margin.
    public static let expectedWarningMs: Int64 = stillLimitMs + 10_000

    private let scheduler: Scheduler
    private let testLog: @MainActor () -> EventLogging?
    private let warning: BeltWarningSink
    /// The speed of the last few seconds, or nil.
    private let freshSpeed: @MainActor () -> Double?
    private let onChange: @MainActor (_ stopping: Bool) -> Void
    /// The check is over: the belt was seen still, or not.
    private let onResult: @MainActor (_ still: Bool) -> Void

    private var active = false
    private var warned = false
    private var expected = false
    private var command: Cancellable?
    private var timer: Cancellable?

    /// Numbers the checks, so that a late answer does not belong to a newer one.
    private var round = 0

    public init(
        scheduler: Scheduler,
        testLog: @escaping @MainActor () -> EventLogging?,
        warning: BeltWarningSink,
        freshSpeed: @escaping @MainActor () -> Double?,
        onChange: @escaping @MainActor (Bool) -> Void,
        onResult: @escaping @MainActor (Bool) -> Void
    ) {
        self.scheduler = scheduler
        self.testLog = testLog
        self.warning = warning
        self.freshSpeed = freshSpeed
        self.onChange = onChange
        self.onResult = onResult
    }

    /// False when the belt is seen still now: then nothing has to be sent.
    public func check() -> Bool {
        let still = isStill(freshSpeed())
        if !still && !active {
            active = true
            onChange(true)
        }
        return !still
    }

    /// After `check` said true. A nil `control` is a failure at once.
    public func send(_ control: TreadmillControl?) {
        if !active { return }
        round += 1
        let current = round
        guard let control else {
            finish(still: false)
            return
        }
        command?.cancel()
        timer?.cancel()
        let sentMs = scheduler.elapsedMs
        expected = true
        warning.expect(inMs: Self.expectedWarningMs)
        command = control.stopBelt { [weak self] stopped in
            guard let self else { return }
            self.testLog()?.event("treadmill_command", [
                ("command", .string("stop")),
                ("value", .null),
                ("result", .bool(stopped)),
                ("answer_ms", .int(self.scheduler.elapsedMs - sentMs)),
            ])
            if !self.active || current != self.round { return }
            if stopped {
                self.timer = self.scheduler.after(Self.stillLimitMs) { [weak self] in
                    guard let self, self.active, current == self.round else { return }
                    self.finish(still: self.isStill(self.freshSpeed()))
                }
            } else {
                self.finish(still: self.isStill(self.freshSpeed()))
            }
        }
    }

    /// A speed just reported.
    public func seen(_ speedMps: Double) {
        if !isStill(speedMps) { return }
        if active { finish(still: true) }
        if warned {
            warned = false
            warning.clear()
            onResult(true)
        }
    }

    public func linkGone() {
        if active { finish(still: false) }
    }

    private func isStill(_ speedMps: Double?) -> Bool {
        speedMps.map { $0 < BeltWatcher.movingMps } ?? false
    }

    private func finish(still: Bool) {
        active = false
        round += 1
        timer?.cancel()
        if still && (warned || expected) { warning.clear() }
        if !still { warning.warn() }
        expected = false
        warned = !still
        onChange(false)
        onResult(still)
    }
}
