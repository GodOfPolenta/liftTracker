// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import LiftTrackerCore
import WatchKit

/// The vibrations of a workout, each signal with its own pattern.
@MainActor
final class Haptics: WatchBuzzing {
    /// Long enough for one haptic to be felt apart from the next.
    private static let gapNanoseconds: UInt64 = 900_000_000

    func buzz(_ signal: WatchSignal) {
        switch signal {
        // Two strong pulses, as on the Wear OS watch.
        case .restOver: play(.notification, times: 2)
        case .timerStart: play(.start, times: 2)
        case .goalReached: play(.success, times: 2)
        case .confirm: play(.click, times: 1)
        case .opened: play(.directionUp, times: 1)
        }
    }

    private func play(_ type: WKHapticType, times: Int) {
        WKInterfaceDevice.current().play(type)
        guard times > 1 else { return }
        Task {
            for _ in 1..<times {
                try? await Task.sleep(nanoseconds: Self.gapNanoseconds)
                WKInterfaceDevice.current().play(type)
            }
        }
    }
}
