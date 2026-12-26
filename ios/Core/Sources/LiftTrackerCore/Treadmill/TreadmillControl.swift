// SPDX-License-Identifier: AGPL-3.0-or-later

/// What the app can tell a connected treadmill to do. There is deliberately no speed.
///
/// The answer comes once in `completion`, false when the machine refuses or does not answer in
/// time. Cancelling the returned value means that nothing more of the command is written and
/// `completion` is never called; what is already written cannot be taken back.
@MainActor
public protocol TreadmillControl: AnyObject {
    /// Nil when the machine does not accept a target incline.
    var inclinationRange: InclinationRange? { get }

    @discardableResult
    func setIncline(_ percent: Double, completion: @escaping @MainActor (Bool) -> Void) -> Cancellable

    /// The FTMS stop.
    @discardableResult
    func stopBelt(completion: @escaping @MainActor (Bool) -> Void) -> Cancellable

    /// The FTMS start or resume, at the speed the machine chooses.
    @discardableResult
    func startBelt(completion: @escaping @MainActor (Bool) -> Void) -> Cancellable
}
