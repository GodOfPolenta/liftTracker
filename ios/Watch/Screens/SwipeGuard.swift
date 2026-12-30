// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore

/// A swipe to the right may begin and end on a wide button, which would take it for a tap.
@MainActor
enum SwipeGuard {
    private static let window = Duration.milliseconds(500)
    private static var movedAt: ContinuousClock.Instant?

    /// A finger is going sideways.
    static func moved() { movedAt = .now }

    /// Runs `action` unless the touch was a swipe.
    static func tap(_ action: @MainActor () -> Void) {
        if let movedAt, movedAt.duration(to: .now) < window { return }
        action()
    }
}
