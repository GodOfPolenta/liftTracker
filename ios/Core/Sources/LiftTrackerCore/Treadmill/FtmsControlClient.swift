// SPDX-License-Identifier: AGPL-3.0-or-later

/// The bytes of the control point characteristic of one connection.
@MainActor
public protocol ControlPointPort: AnyObject {
    /// Writes with response; calls `failed` when the write is refused or cannot be made.
    func write(_ bytes: [UInt8], failed: @escaping @MainActor () -> Void)
}

/// The FTMS control point of one connection: a new connection needs a new instance, so that
/// control is requested again. The indications must be subscribed before the first command and
/// handed to `received`; call `invalidate` when the connection closes.
///
/// Inclines go one after the other. A stop or a start does not wait behind an incline still
/// unanswered. Each request is written once and waits 5 s for its answer.
@MainActor
public final class FtmsControlClient: TreadmillControl {
    public static let timeoutMs: Int64 = 5_000

    public let inclinationRange: InclinationRange?
    public let resistanceRange: ResistanceRange?
    private let port: ControlPointPort
    private let scheduler: Scheduler
    private var granted = false
    private var dead = false
    private var waiting: [Waiter] = []
    private var inclines: [(Operation, Double)] = []
    private var incline: Operation?

    public init(
        inclinationRange: InclinationRange?, resistanceRange: ResistanceRange? = nil,
        port: ControlPointPort, scheduler: Scheduler
    ) {
        self.inclinationRange = inclinationRange
        self.resistanceRange = resistanceRange
        self.port = port
        self.scheduler = scheduler
    }

    /// A value indicated by the control point.
    public func received(_ bytes: [UInt8]) {
        if dead { return }
        guard let response = ControlPointResponse.parse(bytes) else { return }
        for waiter in waiting where waiter.op == response.requestOp {
            resolve(waiter, response.result)
        }
    }

    /// The connection is gone: nothing more is written, and what waits fails a moment later.
    public func invalidate() {
        if dead { return }
        dead = true
        let pending = waiting
        let queued = inclines
        waiting = []
        inclines = []
        for waiter in pending { waiter.timer?.cancel() }
        _ = scheduler.after(0) {
            for waiter in pending where !waiter.operation.cancelled { waiter.then(nil) }
            for (operation, _) in queued where !operation.cancelled { operation.finish(false) }
        }
    }

    @discardableResult
    public func setIncline(_ percent: Double, completion: @escaping @MainActor (Bool) -> Void) -> Cancellable {
        let operation = Operation(completion)
        operation.onCancel = { [weak self, weak operation] in
            guard let self, let operation else { return }
            self.drop(operation)
            self.inclines.removeAll { $0.0 === operation }
            if self.incline === operation { self.nextIncline() }
        }
        if dead {
            fail(operation)
            return operation
        }
        inclines.append((operation, percent))
        if incline == nil { nextIncline() }
        return operation
    }

    @discardableResult
    public func stopBelt(completion: @escaping @MainActor (Bool) -> Void) -> Cancellable {
        sendOrAskAgain(ControlPoint.stop(), completion)
    }

    @discardableResult
    public func startBelt(completion: @escaping @MainActor (Bool) -> Void) -> Cancellable {
        sendOrAskAgain(ControlPoint.startOrResume(), completion)
    }

    public func setResistance(_ level: Double, completion: @escaping @MainActor (CommandResult) -> Void) {
        guard let request = ControlPoint.setTargetResistance(level) else {
            _ = scheduler.after(0) { completion(.refused) }
            return
        }
        sendResistance(request, Operation { _ in }, askAgain: true) { result in
            switch result {
            case .success: completion(.accepted)
            case .notSupported: completion(.notSupported)
            case nil: completion(.noAnswer)
            default: completion(.refused)
            }
        }
    }

    /// Asks for control when it is not there. A refused request for control says nothing about the
    /// command itself; `then` gets nil without an answer in time.
    private func sendResistance(
        _ request: [UInt8], _ operation: Operation, askAgain: Bool,
        _ then: @escaping @MainActor (ControlPointResult?) -> Void
    ) {
        if !granted {
            ask(ControlPoint.requestControl(), operation) { [weak self] result in
                guard let self, result == .success else {
                    then(result.map { _ in .operationFailed })
                    return
                }
                self.granted = true
                self.sendResistance(request, operation, askAgain: askAgain, then)
            }
            return
        }
        ask(request, operation) { [weak self] result in
            // Refused because control was lost in the meantime: ask again, once.
            if let self, askAgain, result == .controlNotPermitted {
                self.sendResistance(request, operation, askAgain: false, then)
            } else {
                then(result)
            }
        }
    }

    private func nextIncline() {
        incline = nil
        if inclines.isEmpty { return }
        let (operation, percent) = inclines.removeFirst()
        incline = operation
        let done: @MainActor (Bool) -> Void = { [weak self] accepted in
            operation.finish(accepted)
            // The answer may have cancelled it and started the next one already.
            if let self, self.incline === operation { self.nextIncline() }
        }
        requested(operation) { [weak self] granted in
            guard let self, granted, let request = ControlPoint.setTargetInclination(percent) else {
                done(false)
                return
            }
            self.send(request, operation, done)
        }
    }

    private func sendOrAskAgain(_ request: [UInt8], _ completion: @escaping @MainActor (Bool) -> Void) -> Operation {
        let operation = Operation(completion)
        operation.onCancel = { [weak self, weak operation] in
            if let operation { self?.drop(operation) }
        }
        if dead {
            fail(operation)
            return operation
        }
        // Refused because control was lost in the meantime: ask again, once.
        let again: @MainActor () -> Void = { [weak self] in
            guard let self, !self.granted else {
                operation.finish(false)
                return
            }
            self.requested(operation) { [weak self] granted in
                guard let self, granted else {
                    operation.finish(false)
                    return
                }
                self.send(request, operation) { operation.finish($0) }
            }
        }
        requested(operation) { [weak self] granted in
            guard let self, granted else {
                again()
                return
            }
            self.send(request, operation) { accepted in
                if accepted { operation.finish(true) } else { again() }
            }
        }
        return operation
    }

    /// Asks for control when first needed.
    private func requested(_ operation: Operation, _ then: @escaping @MainActor (Bool) -> Void) {
        if operation.cancelled { return }
        if granted {
            then(true)
            return
        }
        send(ControlPoint.requestControl(), operation) { [weak self] accepted in
            self?.granted = accepted
            then(accepted)
        }
    }

    private func send(_ request: [UInt8], _ operation: Operation, _ then: @escaping @MainActor (Bool) -> Void) {
        ask(request, operation) { then($0 == .success) }
    }

    /// `then` gets nil without an answer in time.
    private func ask(
        _ request: [UInt8], _ operation: Operation, _ then: @escaping @MainActor (ControlPointResult?) -> Void
    ) {
        if operation.cancelled { return }
        if dead {
            _ = scheduler.after(0) { if !operation.cancelled { then(nil) } }
            return
        }
        let waiter = Waiter(op: request[0], operation: operation, then: then)
        waiting.append(waiter)
        waiter.timer = scheduler.after(Self.timeoutMs) { [weak self] in self?.resolve(waiter, nil) }
        port.write(request) { [weak self] in self?.resolve(waiter, nil) }
    }

    private func resolve(_ waiter: Waiter, _ result: ControlPointResult?) {
        guard let index = waiting.firstIndex(where: { $0 === waiter }) else { return }
        waiting.remove(at: index)
        waiter.timer?.cancel()
        if result == .controlNotPermitted { granted = false }
        if !waiter.operation.cancelled { waiter.then(result) }
    }

    private func drop(_ operation: Operation) {
        for waiter in waiting where waiter.operation === operation { waiter.timer?.cancel() }
        waiting.removeAll { $0.operation === operation }
    }

    private func fail(_ operation: Operation) {
        _ = scheduler.after(0) { operation.finish(false) }
    }
}

/// One command of the caller, from the request for control to its answer.
@MainActor
private final class Operation: Cancellable {
    private(set) var cancelled = false
    private var completion: (@MainActor (Bool) -> Void)?
    var onCancel: (@MainActor () -> Void)?

    init(_ completion: @escaping @MainActor (Bool) -> Void) {
        self.completion = completion
    }

    func finish(_ accepted: Bool) {
        guard !cancelled, let completion else { return }
        self.completion = nil
        completion(accepted)
    }

    func cancel() {
        if cancelled || completion == nil { return }
        cancelled = true
        completion = nil
        onCancel?()
    }
}

/// One written request that waits for its answer.
@MainActor
private final class Waiter {
    let op: UInt8
    let operation: Operation
    let then: @MainActor (ControlPointResult?) -> Void
    var timer: Cancellable?

    init(op: UInt8, operation: Operation, then: @escaping @MainActor (ControlPointResult?) -> Void) {
        self.op = op
        self.operation = operation
        self.then = then
    }
}
