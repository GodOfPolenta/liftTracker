// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Constants of `docs/watch-protocol.md`, used by the phone and the watch.
public enum WatchProtocol {
    public static let snapshotSchema = "lifttracker.watch/1"
    public static let eventsSchema = "lifttracker.watch-events/1"
    public static let routinesSchema = "lifttracker.watch-routines/1"
    public static let heartSchema = "lifttracker.watch-heart/1"
    public static let liveSchema = "lifttracker.watch-live/1"

    /// Length of the watch id; as text it is twice as many hex digits.
    public static let watchIdBytes = 6

    public static let maxCompressedBytes = 64 * 1024
    public static let maxMessageBytes = 512 * 1024
}
