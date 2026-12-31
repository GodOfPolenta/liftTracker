// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore

/// A swipe may begin and end on a wide button, which would take it for a tap.
@MainActor
enum SwipeGuard {
    private static let window = Duration.milliseconds(500)
    /// A finger is going sideways, or was until it was lifted.
    private static var sideways = false
    private static var liftedAt: ContinuousClock.Instant?
    private static var lockedUntil: ContinuousClock.Instant?

    static func began() { sideways = true }

    /// The touch is over, also when the system took it away.
    static func ended() {
        if sideways { liftedAt = .now }
        sideways = false
    }

    /// A screen went away by itself: a tap meant for it does nothing on the button now under the finger.
    static func screenLeft() { lockedUntil = .now.advanced(by: .milliseconds(800)) }

    /// Runs `action` unless the touch was a swipe.
    static func tap(_ action: @MainActor () -> Void) {
        if let lockedUntil, .now < lockedUntil { return }
        if sideways { return }
        if let liftedAt, liftedAt.duration(to: .now) < window { return }
        action()
    }
}
