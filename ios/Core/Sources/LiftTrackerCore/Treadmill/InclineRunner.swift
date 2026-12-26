// SPDX-License-Identifier: AGPL-3.0-or-later

/// Sends what `InclineControl` asks for. Turning it off cancels what is not sent yet and sends nothing.
@MainActor
public final class InclineRunner {
    private let scheduler: Scheduler
    /// Called after the answer to a command.
    private let onAnswer: @MainActor () -> Void
    private let testLog: @MainActor () -> EventLogging?

    private var control: InclineControl?
    private var command: Cancellable?

    public init(
        scheduler: Scheduler,
        testLog: @escaping @MainActor () -> EventLogging? = { nil },
        onAnswer: @escaping @MainActor () -> Void
    ) {
        self.scheduler = scheduler
        self.testLog = testLog
        self.onAnswer = onAnswer
    }

    public var isOn: Bool { control?.isOn == true }
    public var status: InclineStatus { control?.status ?? .off }
    public var offReason: InclineOff? { control?.offReason }
    public var range: HeartRange? { control?.range }

    public func turnOn(_ machine: InclinationRange, _ range: HeartRange, atMs: Int64) {
        command?.cancel()
        let new = InclineControl(machine: machine, range: range)
        new.turnOn(atMs)
        control = new
    }

    public func turnOff(_ reason: InclineOff? = nil) {
        command?.cancel()
        command = nil
        control?.turnOff(reason)
    }

    /// Forgets why it was last off, for a new session.
    public func reset() {
        turnOff()
        control = nil
    }

    public func change(_ range: HeartRange) { control?.range = range }

    public func tick(_ input: InclineInput, _ machine: TreadmillControl) {
        guard let active = control else { return }
        let target = active.tick(input)
        if !active.isOn { command?.cancel() }
        guard let target else { return }
        let sentMs = scheduler.elapsedMs
        command = machine.setIncline(target) { [weak self] result in
            guard let self else { return }
            self.testLog()?.event("treadmill_command", [
                ("command", .string("incline")),
                ("value", .double(target)),
                ("result", .bool(result)),
                ("answer_ms", .int(self.scheduler.elapsedMs - sentMs)),
            ])
            active.commandResult(result)
            self.onAnswer()
        }
    }
}
