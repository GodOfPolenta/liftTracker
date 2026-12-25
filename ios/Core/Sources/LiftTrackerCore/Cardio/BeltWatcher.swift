// SPDX-License-Identifier: AGPL-3.0-or-later

public enum BeltEvent: Equatable, Sendable {
    /// A session should start; the belt has been moving since `sinceMs`.
    case start(sinceMs: Int64)
    /// The session should end at `lastMovedMs`.
    case end(lastMovedMs: Int64)
}

/// When a session starts and ends by itself (docs/treadmill.md, "Automatic recording").
/// Fed about once per second with a monotonic time.
public final class BeltWatcher {
    public static let movingMps = 0.1
    public static let startAfterMs: Int64 = 3_000
    public static let endAfterMs: Int64 = 180_000

    private var armed = true
    private var movingSinceMs: Int64?
    private var stillSinceMs: Int64?
    private var lastMovedMs: Int64?

    public init() {}

    /// A new connection counts as a belt that has been still.
    public func newConnection() {
        armed = true
        movingSinceMs = nil
        stillSinceMs = nil
    }

    /// `movingAtMs` is nil when the session is started by hand.
    public func sessionStarted(_ movingAtMs: Int64?) {
        armed = false
        lastMovedMs = movingAtMs
        stillSinceMs = nil
    }

    /// A session was stopped, saved or discarded: the belt has to be still before the next one.
    public func sessionClosed() {
        armed = false
        movingSinceMs = nil
    }

    /// `speedMps` is nil when it is not known. `blocked` while a session waits to be saved.
    public func update(atMs: Int64, speedMps: Double?, recording: Bool, blocked: Bool) -> BeltEvent? {
        guard let speedMps else {
            movingSinceMs = nil
            stillSinceMs = nil
            return nil
        }
        return speedMps >= Self.movingMps
            ? moving(atMs, recording: recording, blocked: blocked)
            : still(atMs, recording: recording)
    }

    private func moving(_ atMs: Int64, recording: Bool, blocked: Bool) -> BeltEvent? {
        stillSinceMs = nil
        lastMovedMs = atMs
        let since = movingSinceMs ?? atMs
        movingSinceMs = since
        let start = !recording && !blocked && armed && atMs - since >= Self.startAfterMs
        return start ? .start(sinceMs: since) : nil
    }

    private func still(_ atMs: Int64, recording: Bool) -> BeltEvent? {
        movingSinceMs = nil
        if !recording {
            armed = true
            return nil
        }
        let since = stillSinceMs ?? atMs
        stillSinceMs = since
        // A session started by hand on a belt that never moved is not ended by itself.
        guard let moved = lastMovedMs else { return nil }
        return atMs - since >= Self.endAfterMs ? .end(lastMovedMs: moved) : nil
    }
}
