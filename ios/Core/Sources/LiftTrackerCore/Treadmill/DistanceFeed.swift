// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The set being recorded and the whole metres covered.
public struct RecordedDistance: Equatable, Sendable {
    public var ref: SetRef
    public var metres: Double

    public init(ref: SetRef, metres: Double) {
        self.ref = ref
        self.metres = metres
    }
}

extension TreadmillRecording {
    /// The set of the running session and the whole metres covered; nil without either.
    public func recordedDistance() -> RecordedDistance? {
        guard let ref = recordedSet(), let metres = state.live.distanceM, metres.isFinite else { return nil }
        return RecordedDistance(ref: ref, metres: metres.rounded(.down))
    }

    /// What `treadmillRecording` answers for the running session.
    public func recordedSetAnswer() -> String { recordedSetJson(recordedSet(), startedAtMs: state.startedAtMs) }
}

/// Tells the distance of the set being recorded every `periodMs` while a session runs, and nil once when it ends.
@MainActor
public final class DistanceFeed {
    public static let periodMs: Int64 = 10_000

    private let scheduler: Scheduler
    private let recorded: () -> RecordedDistance?
    private let tell: (RecordedDistance?) -> Void
    private var loop: Cancellable?
    private var startedAtMs: Int64?

    public init(scheduler: Scheduler, recorded: @escaping () -> RecordedDistance?,
                tell: @escaping (RecordedDistance?) -> Void) {
        self.scheduler = scheduler
        self.recorded = recorded
        self.tell = tell
    }

    /// Every state of the recording goes through here; only the start of the session counts.
    public func update(startedAtMs next: Int64?) {
        if next == startedAtMs { return }
        startedAtMs = next
        loop?.cancel()
        loop = nil
        guard next != nil else {
            tell(nil)
            return
        }
        tell(recorded())
        loop = scheduler.every(Self.periodMs) { [weak self] in
            guard let self else { return }
            self.tell(self.recorded())
        }
    }
}
