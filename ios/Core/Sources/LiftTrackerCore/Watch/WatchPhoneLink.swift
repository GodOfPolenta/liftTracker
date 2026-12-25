// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The latest snapshot of the page. `version` changes on every publish, also of the same text.
public struct PublishedSnapshot: Equatable, Sendable {
    public let version: Int64
    public let json: String
    public let running: Bool
}

/// The heart rate the watch sent last; `atElapsedMs` is when it arrived.
public struct LiveHeart: Equatable, Sendable {
    public let bpm: Int
    public let atElapsedMs: Int64
}

/// The phone's side of the workout on the watch (`docs/watch-protocol.md`): the option, the latest snapshot
/// and what the watch sent that the page has not had yet. The app carries it over WatchConnectivity.
@MainActor
public final class WatchPhoneLink {
    /// How long a live value counts as the current one.
    public static let liveFreshMs: Int64 = 10_000

    private static let enabledKey = "watch_enabled"
    private static let versionKey = "watch_version"
    private static let workoutKey = "watch_workout"

    private let scheduler: Scheduler
    private let values: KeyValues
    private let log: EventLogging?

    public private(set) var published: PublishedSnapshot?
    public private(set) var live: LiveHeart?

    /// A snapshot to send to the watch.
    public var onPublish: ((PublishedSnapshot) -> Void)?
    /// A workout not seen before is in progress: the app starts the watch app.
    public var onWorkoutStarted: (() -> Void)?
    /// Sees every message of the watch but the live one, with or without a page.
    public var onMessage: ((String) -> Void)?
    /// Hands a message to the page (`eventsScript`) and reports whether it took it; nil without a page.
    public var deliver: ((String, @escaping @MainActor (Bool) -> Void) -> Void)? {
        didSet {
            // Answers of the page before this one no longer count.
            generation += 1
            delivering = []
            flush()
        }
    }

    /// Events and heart messages the page has not had, only the latest of each.
    private var waiting: [Outgoing: String] = [:]
    private var delivering: Set<Outgoing> = []
    private var generation = 0

    public init(scheduler: Scheduler, values: KeyValues, log: EventLogging? = nil) {
        self.scheduler = scheduler
        self.values = values
        self.log = log
    }

    /// On until turned off (`docs/ios.md`).
    public var enabled: Bool { values.string(Self.enabledKey) != "false" }

    public func setEnabled(_ on: Bool) {
        values.set(Self.enabledKey, on ? "true" : "false")
        if !on {
            live = nil
        } else if let published {
            onPublish?(published)
            open(published)
        }
    }

    /// The snapshot of the page; one that is no snapshot, or too large, is ignored.
    public func publish(_ json: String) {
        guard fitsWatch(json), let running = workoutRunning(json) else { return }
        log?.event("snapshot", [("json", .string(json))])
        // Always growing, also across restarts and a clock set back.
        let last = values.string(Self.versionKey).flatMap { Int64($0) } ?? 0
        let version = max(scheduler.nowMs, last + 1)
        values.set(Self.versionKey, String(version))
        let next = PublishedSnapshot(version: version, json: json, running: running)
        published = next
        guard enabled else { return }
        onPublish?(next)
        open(next)
    }

    /// There is no page any more that the snapshot would belong to.
    public func forgetSnapshot() {
        published = nil
    }

    /// A message of the watch. The live value stays here; the others wait for the page.
    public func receive(_ message: String) {
        guard enabled else { return }
        log?.event("message", [("json", .string(message))])
        if let reading = WatchLive.parse(message) {
            live = LiveHeart(bpm: reading.bpm, atElapsedMs: scheduler.elapsedMs)
            return
        }
        onMessage?(message)
        let schema = (try? WatchJSON.parse(message)?.fields().text("schema")) ?? nil
        switch schema {
        case WatchProtocol.eventsSchema: waiting[.events] = message
        case WatchProtocol.heartSchema: waiting[.heart] = message
        default: return
        }
        flush()
    }

    /// Tries again to hand over what waits: when the app comes to the foreground or the page has loaded.
    public func flush() {
        for kind in Outgoing.allCases {
            guard let deliver, let message = waiting[kind], !delivering.contains(kind) else { continue }
            delivering.insert(kind)
            let page = generation
            deliver(message) { [weak self] taken in
                guard let self, page == self.generation else { return }
                self.delivering.remove(kind)
                guard taken else { return }
                if self.waiting[kind] == message {
                    self.waiting[kind] = nil
                } else {
                    // A newer one arrived meanwhile.
                    self.flush()
                }
            }
        }
    }

    /// The current heart rate of the watch, or nil without a fresh one.
    public var freshBpm: Int? {
        guard let live, scheduler.elapsedMs - live.atElapsedMs < Self.liveFreshMs else { return nil }
        return live.bpm
    }

    private func open(_ snapshot: PublishedSnapshot) {
        let workout = runningWorkoutId(snapshot.json)
        guard WatchOpening.shouldOpen(enabled: true, workout: workout,
                                      lastShown: values.string(Self.workoutKey), screenOpen: false) else { return }
        values.set(Self.workoutKey, workout)
        onWorkoutStarted?()
    }
}
