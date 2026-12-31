// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A set of the workout in progress of the web app.
public struct SetRef: Equatable, Hashable, Sendable {
    public let workoutId: String
    public let setId: String

    public init(workoutId: String, setId: String) {
        self.workoutId = workoutId
        self.setId = setId
    }
}

private func isUuid(_ text: String) -> Bool {
    let groups = text.split(separator: "-", omittingEmptySubsequences: false)
    return groups.map(\.utf8.count) == [8, 4, 4, 4, 12]
        && groups.allSatisfy { $0.allSatisfy { $0.isASCII && $0.isHexDigit } }
}

/// Nil unless both ids are UUIDs.
public func setRef(_ workoutId: String?, _ setId: String?) -> SetRef? {
    guard let workoutId, let setId, isUuid(workoutId), isUuid(setId) else { return nil }
    return SetRef(workoutId: workoutId, setId: setId)
}

/// What `treadmillRecording` answers (docs/app-host.md); `startedAtMs` is when the session began. The ids are UUIDs: nothing to escape.
public func recordedSetJson(_ ref: SetRef?, startedAtMs: Int64? = nil) -> String {
    guard let ref else { return "" }
    let started = startedAtMs.map { ",\"started_ms\":\($0)" } ?? ""
    return "{\"workout\":\"\(ref.workoutId)\",\"set\":\"\(ref.setId)\"\(started)}"
}

/// Follows a set from `treadmillOpen` to `treadmillTake` (docs/app-host.md). The reference waits
/// for a session, is bound to the one that starts, and becomes a result when that one is saved.
/// Everything is in the values, so that it survives the process.
public final class TreadmillHandoff {
    private let values: KeyValues

    public init(_ values: KeyValues) { self.values = values }

    private var pending: SetRef? {
        get {
            guard let parts = values.string("set_pending")?.split(separator: " ").map(String.init), parts.count == 2
            else { return nil }
            return setRef(parts[0], parts[1])
        }
        set { values.set("set_pending", newValue.map { "\($0.workoutId) \($0.setId)" }) }
    }

    private var bound: (session: String, ref: SetRef)? {
        get {
            guard let parts = values.string("set_bound")?.split(separator: " ").map(String.init), parts.count == 3,
                  let ref = setRef(parts[1], parts[2])
            else { return nil }
            return (parts[0], ref)
        }
        set { values.set("set_bound", newValue.map { "\($0.session) \($0.ref.workoutId) \($0.ref.setId)" }) }
    }

    /// `runningId` is the session being recorded, which the set then belongs to.
    public func open(_ ref: SetRef, runningId: String?) {
        if let runningId {
            pending = nil
            bound = (runningId, ref)
        } else {
            pending = ref
        }
    }

    /// The set that the session of `sessionId` belongs to, or nil.
    public func boundTo(_ sessionId: String) -> SetRef? {
        guard let bound, bound.session == sessionId else { return nil }
        return bound.ref
    }

    /// The screen was opened by hand: no set is waiting any more.
    public func clearPending() { pending = nil }

    public func started(_ sessionId: String) {
        guard let ref = pending else { return }
        bound = (sessionId, ref)
        pending = nil
    }

    /// The session left nothing to save: its set waits for the next one.
    public func nothingRecorded(_ sessionId: String) {
        guard let current = bound, current.session == sessionId else { return }
        if pending == nil { pending = current.ref }
        bound = nil
    }

    public func discarded(_ sessionId: String) {
        pending = nil
        if bound?.session == sessionId { bound = nil }
    }

    /// True when there is now a result for the page.
    public func saved(_ session: CardioHeader) -> Bool {
        guard let current = bound, current.session == session.id else { return false }
        let distance = session.summary.distanceM.flatMap { $0.isFinite ? String($0) : nil } ?? "null"
        // The session id is a UUID of this app: nothing to escape.
        let result = "{\"workout\":\"\(current.ref.workoutId)\",\"set\":\"\(current.ref.setId)\","
            + "\"session\":\"\(session.id)\",\"duration_s\":\(session.summary.durationS),"
            + "\"distance_m\":\(distance),\"ended_at\":\"\(CardioInstant.string(session.endedAtMs))\"}"
        values.set("set_result", result)
        bound = nil
        return true
    }

    /// The result the page has not taken yet, or an empty string.
    public var result: String { values.string("set_result") ?? "" }

    /// The page took it. A newer one stays.
    public func taken(_ result: String) {
        if result == self.result { values.set("set_result", nil) }
    }
}
