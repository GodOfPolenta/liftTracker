// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// When a workout left open on the watch is given up. All times are on one monotonic clock, in ms.
/// watchOS has no waiting service, so only the abandoned rule of the Wear OS watch applies.
public enum WatchLifetime {
    public static let abandonedLimitMs: Int64 = 3 * 60 * 60 * 1_000

    /// A workout without phone and taps for 3 hours; `lastUsed` is when a phone was reachable or something tapped.
    public static func isAbandoned(now: Int64, hasWorkout: Bool, reachable: Bool, lastUsed: Int64) -> Bool {
        hasWorkout && !reachable && now - lastUsed >= abandonedLimitMs
    }

    /// Whether the app, starting with a stored workout, shows and measures it: only when used recently.
    /// `usedAtMs` and `nowMs` are wall clock times.
    public static func startsAbandoned(hasWorkout: Bool, usedAtMs: Int64, nowMs: Int64) -> Bool {
        hasWorkout && nowMs - usedAtMs >= abandonedLimitMs
    }
}
