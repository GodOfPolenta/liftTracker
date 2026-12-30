// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore

/// A swipe to the right may begin and end on a wide button, which would take it for a tap.
@MainActor
enum SwipeGuard {
    private static let window = Duration.milliseconds(500)
    /// A finger is going sideways, or was until it was lifted.
    private static var sideways = false
    private static var liftedAt: ContinuousClock.Instant?

    static func began() { sideways = true }

    /// The touch is over, also when the system took it away.
    static func ended() {
        if sideways { liftedAt = .now }
        sideways = false
    }

    /// Runs `action` unless the touch was a swipe.
    static func tap(_ action: @MainActor () -> Void) {
        if sideways { return }
        if let liftedAt, liftedAt.duration(to: .now) < window { return }
        action()
    }
}
