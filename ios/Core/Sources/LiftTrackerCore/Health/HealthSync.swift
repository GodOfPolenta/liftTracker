// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Copies the health store to the backend. The first read of a type, another server or another account go
/// back 30 days; later runs send only the changes. An anchor only advances after the upload of what it covers.
public actor HealthSync {
    public static let minIntervalMs: Int64 = 6 * 3_600_000
    public static let history: TimeInterval = 30 * 86_400

    private struct UploadFailed: Error {
        let error: HealthError
    }

    private struct Counts {
        var sent = 0
        var skipped = 0
    }

    private let source: HealthSource
    private let store: HealthStateStore
    private let server: @Sendable () -> ServerConfig?
    private let api: ApiClient
    private let now: @Sendable () -> Date
    private let onStatus: @Sendable (HealthSyncStatus) -> Void
    private var running = false

    public init(
        source: HealthSource,
        store: HealthStateStore,
        server: @escaping @Sendable () -> ServerConfig?,
        api: ApiClient,
        now: @escaping @Sendable () -> Date = { Date() },
        onStatus: @escaping @Sendable (HealthSyncStatus) -> Void = { _ in }
    ) {
        self.source = source
        self.store = store
        self.server = server
        self.api = api
        self.now = now
        self.onStatus = onStatus
    }

    public func status() -> HealthSyncStatus { status(of: store.load()) }

    /// Automatic sync, at most once every 6 hours.
    public func syncIfDue() async {
        let elapsed = nowMs() - store.load().lastAttemptAt
        // A negative time means the clock was moved back: do not wait for it to catch up.
        if elapsed >= 0 && elapsed < Self.minIntervalMs { return }
        await sync()
    }

    /// Reads everything again at the next sync, for instance after the user changed what may be read.
    /// Does nothing while a sync is running.
    public func reset() {
        if running { return }
        var state = store.load()
        state.anchors = [:]
        state.sleep = []
        state.lastAttemptAt = 0
        store.save(state)
    }

    /// Does nothing without a server, a health store or a type to read, or while a sync is already running.
    public func sync() async {
        if running { return }
        running = true
        defer { running = false }
        guard let config = server(), await source.isAvailable() else { return }
        let types = await source.types()
        if types.isEmpty { return }

        var state = store.load()
        let scope = Sha256.hex("\(config.url)\n\(config.token)")
        if state.scope != scope {
            state.scope = scope
            state.anchors = [:]
            state.sleep = []
        }
        state.lastAttemptAt = nowMs()
        store.save(state)
        onStatus(status(of: state))

        var counts = Counts()
        do {
            for type in types {
                try await read(type, config, &state, &counts)
            }
            state.lastSyncAt = nowMs()
            state.lastSent = counts.sent
            state.lastSkipped = counts.skipped
            state.error = nil
        } catch let failed as UploadFailed {
            state.error = failed.error
        } catch is CancellationError {
            // Stopped by the system: not an error, the next run goes on.
        } catch {
            state.error = .readFailed
        }
        store.save(state)
        running = false
        onStatus(status(of: state))
    }

    private func read(
        _ type: String,
        _ config: ServerConfig,
        _ state: inout HealthSyncState,
        _ counts: inout Counts
    ) async throws {
        var stored = state.anchors[type]
        var anchor = stored?.anchor
        var since = stored?.since ?? now() - Self.history
        if type == HealthKitMapping.sleepIdentifier && stored == nil { state.sleep = [] }
        var seen = false
        while true {
            try Task.checkCancellation()
            let page: HealthPage
            do {
                page = try await source.page(type: type, anchor: anchor, since: since)
            } catch HealthSourceError.anchorInvalid where stored != nil {
                state.anchors[type] = nil
                if type == HealthKitMapping.sleepIdentifier { state.sleep = [] }
                stored = nil
                anchor = nil
                since = now() - Self.history
                continue
            }
            var sleep = state.sleep
            let changes: [HealthChange]
            if type == HealthKitMapping.sleepIdentifier {
                changes = sleepChanges(page, &sleep)
            } else {
                changes = page.samples.compactMap { HealthKitMapping.record(type, $0).map(HealthChange.upsert) }
                    + page.deletedIds.map(HealthChange.delete)
            }
            try await upload(HealthDelta.of(changes), config, &counts)
            state.sleep = sleep
            seen = seen || !page.samples.isEmpty
            // HealthKit does not say that reading was refused: until something arrives no anchor is kept, so
            // that the history is still read once the user allows it.
            if let next = page.anchor, stored != nil || seen {
                state.anchors[type] = HealthAnchor(anchor: next, since: since)
                stored = state.anchors[type]
                store.save(state)
            }
            guard page.hasMore, let next = page.anchor, next != anchor else { return }
            anchor = next
        }
    }

    /// Applies the page to the kept samples and tells which sessions changed or are gone.
    private func sleepChanges(_ page: HealthPage, _ kept: inout [SleepSample]) -> [HealthChange] {
        let before = SleepSessions.pruned(kept, now: now())
        var samples = Dictionary(before.map { ($0.id, $0) }, uniquingKeysWith: { $1 })
        for sample in page.samples {
            guard case .sleep(let category) = sample.value else { continue }
            samples[sample.id] = SleepSample(
                id: sample.id, start: sample.start, end: sample.end,
                utcOffsetSeconds: sample.utcOffsetSeconds, source: sample.source, category: category)
        }
        for id in page.deletedIds { samples[id] = nil }
        kept = samples.values.sorted { ($0.start, $0.id) < ($1.start, $1.id) }

        let old = Dictionary(SleepSessions.records(before).map { ($0.id, $0) }, uniquingKeysWith: { $1 })
        let new = SleepSessions.records(kept)
        let ids = Set(new.map(\.id))
        return new.filter { old[$0.id] != $0 }.map(HealthChange.upsert)
            + old.keys.filter { !ids.contains($0) }.sorted().map(HealthChange.delete)
    }

    private func upload(_ delta: HealthDelta, _ config: ServerConfig, _ counts: inout Counts) async throws {
        let batches = HealthBatches.of(delta)
        counts.skipped += batches.skipped
        for request in batches.requests {
            let code = await api.postHealthRecords(config, json: request.json).code
            try Task.checkCancellation()
            if let error = error(of: code) { throw UploadFailed(error: error) }
            counts.sent += request.records
        }
    }

    private func error(of code: Int?) -> HealthError? {
        guard let code else { return .unreachable }
        switch UploadRules.classify(code) {
        case .ok: return nil
        case .unauthorized: return .unauthorized
        case .serverError: return .server
        // A 409 is not an accepted upload here.
        case .conflict, .clientError: return .rejected
        }
    }

    private func status(of state: HealthSyncState) -> HealthSyncStatus {
        HealthSyncStatus(
            running: running,
            lastSyncAt: state.lastSyncAt,
            lastSent: state.lastSent,
            lastSkipped: state.lastSkipped,
            error: state.error)
    }

    private func nowMs() -> Int64 { Int64(now().timeIntervalSince1970 * 1000) }
}
