// SPDX-License-Identifier: AGPL-3.0-or-later

/// The countdown, the FTMS start and the wait for the belt to move (docs/treadmill.md,
/// "One press to start"). The recording itself begins with the belt, as always.
@MainActor
public final class BeltStarter {
    public static let countdownS = 5
    public static let moveLimitMs: Int64 = 15_000

    private let scheduler: Scheduler
    private let testLog: @MainActor () -> EventLogging?
    /// Seconds left of the countdown, or nil; and whether the start was sent and the belt is awaited.
    private let onChange: @MainActor (_ countdown: Int?, _ waiting: Bool) -> Void
    private let onFailed: @MainActor () -> Void

    private var busy = false
    private var counting = false
    private var timer: Cancellable?
    private var command: Cancellable?
    private var sentMs: Int64?
    /// Numbers the starts, so that nothing of an aborted one goes on.
    private var round = 0

    public init(
        scheduler: Scheduler,
        testLog: @escaping @MainActor () -> EventLogging?,
        onChange: @escaping @MainActor (Int?, Bool) -> Void,
        onFailed: @escaping @MainActor () -> Void
    ) {
        self.scheduler = scheduler
        self.testLog = testLog
        self.onChange = onChange
        self.onFailed = onFailed
    }

    /// `ready` is asked when the countdown ends: nil sends nothing.
    public func begin(_ ready: @escaping @MainActor () -> TreadmillControl?) {
        if busy { return }
        busy = true
        counting = true
        round += 1
        count(Self.countdownS, round, ready)
    }

    /// Only while counting: a start already sent cannot be taken back.
    public func cancelCountdown() {
        if counting { abort() }
    }

    /// Nothing more is sent or awaited.
    public func abort() {
        if !busy { return }
        timer?.cancel()
        command?.cancel()
        // Also when the belt moved before the answer: then there is no result.
        if sentMs != nil { log(nil) }
        end()
    }

    public func seen(_ speedMps: Double) {
        if speedMps >= BeltWatcher.movingMps { abort() }
    }

    private func count(_ left: Int, _ current: Int, _ ready: @escaping @MainActor () -> TreadmillControl?) {
        onChange(left, false)
        if current != round || !busy { return }
        timer = scheduler.after(1000) { [weak self] in
            guard let self, current == self.round, self.busy else { return }
            if left > 1 {
                self.count(left - 1, current, ready)
            } else {
                self.send(current, ready)
            }
        }
    }

    private func send(_ current: Int, _ ready: @MainActor () -> TreadmillControl?) {
        counting = false
        guard let control = ready() else {
            end()
            return
        }
        onChange(nil, true)
        if current != round || !busy { return }
        sentMs = scheduler.elapsedMs
        command = control.startBelt { [weak self] started in
            guard let self, current == self.round, self.busy else { return }
            self.log(started)
            if started {
                self.timer = self.scheduler.after(Self.moveLimitMs) { [weak self] in
                    guard let self, current == self.round, self.busy else { return }
                    self.fail()
                }
            } else {
                self.fail()
            }
        }
    }

    private func fail() {
        end()
        onFailed()
    }

    private func log(_ result: Bool?) {
        guard let sent = sentMs else { return }
        sentMs = nil
        testLog()?.event("treadmill_command", [
            ("command", .string("start")),
            ("value", .null),
            ("result", .of(result)),
            ("answer_ms", .int(scheduler.elapsedMs - sent)),
        ])
    }

    private func end() {
        busy = false
        counting = false
        sentMs = nil
        timer = nil
        command = nil
        round += 1
        onChange(nil, false)
    }
}
