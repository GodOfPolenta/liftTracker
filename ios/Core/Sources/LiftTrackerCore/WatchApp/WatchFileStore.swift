// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// `WatchStoring` in files of one folder. Each file is replaced as a whole; only heart samples are appended.
@MainActor
public final class WatchFileStore: WatchStoring {
    private let folder: URL
    private var meta: [String: String] = [:]
    public private(set) var watchId = ""

    public init(folder: URL) {
        self.folder = folder
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        for line in (read("meta") ?? "").split(separator: "\n") {
            let parts = line.split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false)
            if parts.count == 2 { meta[String(parts[0])] = String(parts[1]) }
        }
        if let id = read("watch-id"), id.count == WatchProtocol.watchIdBytes * 2 {
            watchId = id
        } else {
            watchId = (0..<WatchProtocol.watchIdBytes)
                .map { _ in String(format: "%02x", UInt8.random(in: .min ... .max)) }
                .joined()
            write("watch-id", watchId)
        }
    }

    public func loadQueue() -> EventQueue {
        guard let text = read("queue.json"), let root = try? WatchJSON.parse(text)?.fields() else {
            return EventQueue()
        }
        let next = root.value("next_seq")?.longValue ?? 1
        return EventQueue(nextSeq: next, events: EventQueue.parseEvents(text) ?? [])
    }

    /// The events message with the next number beside it, in one file so both change at once.
    public func saveQueue(_ queue: EventQueue) {
        let message = queue.message(watch: watchId)
        write("queue.json", "{\"next_seq\":\(queue.nextSeq)," + message.dropFirst())
    }

    /// The version on the first line, then the JSON as received.
    public func loadSnapshot() -> StoredSnapshot? {
        guard let parts = read("snapshot")?.split(separator: "\n", maxSplits: 1), parts.count == 2,
              let version = Int64(parts[0]) else { return nil }
        return StoredSnapshot(json: String(parts[1]), version: version)
    }

    public func saveSnapshot(_ snapshot: StoredSnapshot) {
        write("snapshot", "\(snapshot.version)\n\(snapshot.json)")
    }

    public func loadRoutines() -> String? { read("routines.json") }

    public func saveRoutines(_ json: String) { write("routines.json", json) }

    public func loadOwn() -> String? { read("own.json") }

    public func saveOwn(_ json: String?) {
        if let json { write("own.json", json) } else { try? FileManager.default.removeItem(at: url("own.json")) }
    }

    /// Also writes the file again, so that nothing is appended to a line broken by a kill.
    public func loadHeart() -> HeartBuffer {
        let buffer = HeartBuffer.parse(read("heart.jsonl") ?? "")
        saveHeart(buffer)
        return buffer
    }

    public func appendHeart(_ entry: HeartEntry) -> Bool {
        do {
            let file = try FileHandle(forWritingTo: url("heart.jsonl"))
            defer { try? file.close() }
            _ = try file.seekToEnd()
            try file.write(contentsOf: Data(HeartBuffer.line(entry).utf8))
            return true
        } catch {
            return false
        }
    }

    public func saveHeart(_ buffer: HeartBuffer) {
        write("heart.jsonl", buffer.serialise())
    }

    public var usedAtMs: Int64 {
        get { meta["used_at"].flatMap { Int64($0) } ?? 0 }
        set { setMeta("used_at", String(newValue)) }
    }

    public var shownWorkout: String? {
        get { meta["shown_workout"] }
        set { setMeta("shown_workout", newValue) }
    }

    /// "time id" pairs, separated by commas.
    public var begunRoutines: [String: Int64] {
        get {
            let pairs = (meta["begun_routines"] ?? "").split(separator: ",").compactMap { pair -> (String, Int64)? in
                let parts = pair.split(separator: " ", maxSplits: 1)
                guard parts.count == 2, let at = Int64(parts[0]) else { return nil }
                return (String(parts[1]), at)
            }
            return Dictionary(pairs, uniquingKeysWith: max)
        }
        set {
            setMeta("begun_routines", newValue.isEmpty ? nil : newValue.map { "\($0.value) \($0.key)" }.joined(separator: ","))
        }
    }

    public var goalSignalled: String? {
        get { meta["goal_signalled"] }
        set { setMeta("goal_signalled", newValue) }
    }

    public var finishLearned: Bool {
        get { meta["finish_learned"] == "true" }
        set { setMeta("finish_learned", newValue ? "true" : nil) }
    }

    public var listLearned: Bool {
        get { meta["list_learned"] == "true" }
        set { setMeta("list_learned", newValue ? "true" : nil) }
    }

    private func setMeta(_ key: String, _ value: String?) {
        meta[key] = value
        write("meta", meta.map { "\($0.key)=\($0.value)\n" }.joined())
    }

    private func url(_ name: String) -> URL { folder.appendingPathComponent(name) }

    private func read(_ name: String) -> String? {
        (try? Data(contentsOf: url(name))).flatMap { String(data: $0, encoding: .utf8) }
    }

    /// A failed write leaves the old file; what is in memory is still used and written the next time.
    private func write(_ name: String, _ text: String) {
        try? Data(text.utf8).write(to: url(name), options: .atomic)
    }
}
