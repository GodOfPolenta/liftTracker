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
    /// The snapshot that would end the workout the watch may hold; empty when it holds none.
    private static let endKey = "watch_end"

    private let scheduler: Scheduler
    private let values: KeyValues
    private let log: EventLogging?

    public private(set) var published: PublishedSnapshot?
    public private(set) var live: LiveHeart?

    /// The routines of the page, to go to the watch while the option is on.
    public private(set) var routines: String?
    public var onRoutines: ((String) -> Void)?
    /// A snapshot to send to the watch.
    public var onPublish: ((PublishedSnapshot) -> Void)?
    /// A workout not opened before is in progress: the app starts the watch app and reports whether it did.
    public var onWorkoutStarted: ((_ done: @escaping @MainActor @Sendable (Bool) -> Void) -> Void)?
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
    /// The last snapshot of the page, also while the option is off.
    private var page: String?
    /// What goes into it while a set is recorded.
    private var distance: RecordedDistance?
    /// The workout the watch app was last asked to open for.
    private var attempted: String?
    /// The version of the last snapshot made here to end a workout: it stays to be sent.
    private var withdrawn: Int64?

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
            withdraw()
        } else {
            if let page, let running = workoutRunning(page) { send(page, running: running) }
            if let routines { onRoutines?(routines) }
        }
    }

    /// The routines of the page; a text that is none, or too large, is ignored.
    public func publishRoutines(_ json: String) {
        guard fitsWatch(json), let list = WatchRoutines.parse(json) else { return }
        log?.event("routines", [("count", .of(list.routines.count))])
        routines = json
        if enabled { onRoutines?(json) }
    }

    /// The snapshot of the page; one that is no snapshot, or too large, is ignored.
    public func publish(_ json: String) {
        guard fitsWatch(json), let running = workoutRunning(json) else { return }
        log?.event("snapshot", [("json", .string(json))])
        page = json
        if enabled { send(json, running: running) }
    }

    /// The metres covered for the set being recorded, or nil. They go out with the latest snapshot, only when that
    /// changes it; without a distance nothing is sent, the next snapshot of the page has none.
    public func tellDistance(_ recorded: RecordedDistance?) {
        distance = recorded
        guard recorded != nil, enabled, let page, let last = published, last.running else { return }
        if withDistance(page) != last.json { send(page, running: true) }
    }

    private func withDistance(_ json: String) -> String {
        guard let distance else { return json }
        return WatchCardio.withDistance(json, ref: distance.ref, metres: distance.metres)
    }

    /// There is no page any more that the snapshot would belong to: the watch is told that the workout is over.
    public func forgetSnapshot() {
        page = nil
        routines = nil
        withdraw()
    }

    /// Asks again for the watch app when it could not be opened: the app calls it when the watch app became
    /// installed or the connection was set up.
    public func retryOpen() {
        guard enabled, let published, published.running else { return }
        open(published, again: true)
    }

    private func send(_ page: String, running: Bool) {
        let json = withDistance(page)
        let next = PublishedSnapshot(version: nextVersion(), json: json, running: running)
        published = next
        values.set(Self.endKey, running ? withoutWorkout(json) ?? "" : "")
        onPublish?(next)
        open(next, again: false)
    }

    /// Ends on the watch the workout sent last, also one of an earlier run of the app; the acknowledgements stay.
    private func withdraw() {
        attempted = nil
        values.set(Self.workoutKey, "")
        guard let json = values.string(Self.endKey), !json.isEmpty else {
            if published?.version != withdrawn { published = nil }
            return
        }
        values.set(Self.endKey, "")
        let next = PublishedSnapshot(version: nextVersion(), json: json, running: false)
        published = next
        withdrawn = next.version
        onPublish?(next)
    }

    /// Always growing, also across restarts and a clock set back.
    private func nextVersion() -> Int64 {
        let last = values.string(Self.versionKey).flatMap { Int64($0) } ?? 0
        let version = max(scheduler.nowMs, last + 1)
        values.set(Self.versionKey, String(version))
        return version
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

    /// The workout counts as opened only once the watch app was started.
    private func open(_ snapshot: PublishedSnapshot, again: Bool) {
        let workout = runningWorkoutId(snapshot.json)
        guard let workout, let onWorkoutStarted, !begunOnWatch(snapshot.json), again || workout != attempted,
              WatchOpening.shouldOpen(enabled: true, workout: workout,
                                      lastShown: values.string(Self.workoutKey), screenOpen: false) else { return }
        attempted = workout
        onWorkoutStarted { [weak self] started in
            guard let self, started, self.attempted == workout else { return }
            self.values.set(Self.workoutKey, workout)
        }
    }
}
