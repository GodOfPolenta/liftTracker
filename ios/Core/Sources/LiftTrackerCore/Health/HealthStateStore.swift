// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Why the last sync failed.
public enum HealthError: String, Codable, Sendable {
    case unreachable, unauthorized, server, rejected, readFailed
}

/// What the health screen shows about the syncs.
public struct HealthSyncStatus: Equatable, Sendable {
    public var running: Bool
    /// Epoch ms of the last completed sync.
    public var lastSyncAt: Int64?
    public var lastSent: Int
    public var lastSkipped: Int
    public var error: HealthError?

    public init(
        running: Bool = false,
        lastSyncAt: Int64? = nil,
        lastSent: Int = 0,
        lastSkipped: Int = 0,
        error: HealthError? = nil
    ) {
        self.running = running
        self.lastSyncAt = lastSyncAt
        self.lastSent = lastSent
        self.lastSkipped = lastSkipped
        self.error = error
    }
}

/// How far a type has been read.
public struct HealthAnchor: Codable, Equatable, Sendable {
    public var anchor: String
    /// The start of the first read: later queries keep it.
    public var since: Date

    public init(anchor: String, since: Date) {
        self.anchor = anchor
        self.since = since
    }
}

/// Everything the sync remembers.
public struct HealthSyncState: Codable, Equatable, Sendable {
    /// What the anchors belong to: the server and account they were sent to.
    public var scope: String?
    public var anchors: [String: HealthAnchor] = [:]
    public var sleep: [SleepSample] = []
    /// Epoch ms of the last attempt, 0 when there was none.
    public var lastAttemptAt: Int64 = 0
    public var lastSyncAt: Int64?
    public var lastSent = 0
    public var lastSkipped = 0
    public var error: HealthError?

    public init() {}
}

public protocol HealthStateStore: Sendable {
    func load() -> HealthSyncState
    func save(_ state: HealthSyncState)
}

/// Kept in a private JSON file, like the server settings.
public struct FileHealthStateStore: HealthStateStore {
    private let file: URL

    public init(folder: URL) {
        file = folder.appendingPathComponent("health.json")
    }

    public func load() -> HealthSyncState {
        guard let data = try? Data(contentsOf: file),
              let state = try? JSONDecoder().decode(HealthSyncState.self, from: data)
        else { return HealthSyncState() }
        return state
    }

    public func save(_ state: HealthSyncState) {
        // A failed write only means that something is sent twice, which the server accepts.
        guard let data = try? JSONEncoder().encode(state) else { return }
        try? PrivateFile.write(data, to: file)
    }
}
