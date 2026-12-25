// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// When a new workout opens the watch by itself (`docs/watch-protocol.md`).
public enum WatchOpening {
    /// Once per workout: `lastShown` is the id of the one shown last.
    public static func shouldOpen(enabled: Bool, workout: String?, lastShown: String?, screenOpen: Bool) -> Bool {
        enabled && workout != nil && workout != lastShown && !screenOpen
    }
}
