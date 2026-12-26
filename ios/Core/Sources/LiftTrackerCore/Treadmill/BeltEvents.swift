// SPDX-License-Identifier: AGPL-3.0-or-later

/// The belt's events for home automations (docs/automations.md). Somebody may cut the treadmill's power
/// on "stopped": `seen` only takes a speed the machine has just reported.
@MainActor
public final class BeltEvents {
    public nonisolated static let opened = "treadmill.opened"
    public nonisolated static let started = "treadmill.started"
    public nonisolated static let stopped = "treadmill.stopped"

    private let send: @MainActor (String) -> Void
    /// The belt moved and its stop has not been told yet.
    private var moved = false

    public init(_ send: @escaping @MainActor (String) -> Void) { self.send = send }

    /// While `recording`, a still belt is only a short stop.
    public func seen(_ speedMps: Double, recording: Bool) {
        let moving = speedMps >= BeltWatcher.movingMps
        if moving && !moved {
            moved = true
            send(Self.started)
        } else if !moving && moved && !recording {
            moved = false
            send(Self.stopped)
        }
    }

    /// The link is gone: what the belt does now is unknown, so nothing is sent.
    public func reset() { moved = false }
}
