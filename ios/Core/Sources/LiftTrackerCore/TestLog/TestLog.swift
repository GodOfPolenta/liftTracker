// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The clocks of the test log: `nanos` goes on while the device sleeps.
public struct TestClock: Sendable {
    public let nanos: @Sendable () -> Int64
    public let millis: @Sendable () -> Int64
    /// Local time as `yyyyMMdd-HHmmss`, for the file names.
    public let stamp: @Sendable () -> String

    public init(
        nanos: @escaping @Sendable () -> Int64,
        millis: @escaping @Sendable () -> Int64,
        stamp: @escaping @Sendable () -> String
    ) {
        self.nanos = nanos
        self.millis = millis
        self.stamp = stamp
    }

    public static let system = TestClock(
        nanos: {
            #if canImport(Darwin)
            Int64(clock_gettime_nsec_np(CLOCK_MONOTONIC))
            #else
            Int64(DispatchTime.now().uptimeNanoseconds)
            #endif
        },
        millis: { Int64(Date().timeIntervalSince1970 * 1000) },
        stamp: {
            let formatter = DateFormatter()
            formatter.locale = Locale(identifier: "en_US_POSIX")
            formatter.dateFormat = "yyyyMMdd-HHmmss"
            return formatter.string(from: Date())
        })
}

/// The files of the test mode (`docs/test-mode.md`), written on a queue of its own. A failed write is
/// dropped: it never disturbs who calls. Call it from any thread.
public final class TestLog: EventLogging, @unchecked Sendable {
    public static let maxFiles = 100
    public static let maxBytes = 200 * 1024 * 1024
    private static let motionHeader = "ns,gyro_ns,ax,ay,az,gx,gy,gz\n"
    /// Two seconds of samples.
    private static let rowsAtOnce = 100

    private let folder: URL
    private let clock: TestClock
    private let sink: @Sendable (String) -> Void
    private let limit: Int
    private let eventsName: String
    private let queue = DispatchQueue(label: "lifttracker-test-log", qos: .utility)

    // Used on the queue only.
    private var events: FileHandle?
    private var motion: FileHandle?
    /// Rows not yet written: 50 a second are too many to write one by one.
    private var rows = ""
    private var rowCount = 0
    private var total: Int?
    private var closed = false

    /// `sink` also gets every event line.
    public init(
        folder: URL,
        clock: TestClock = .system,
        sink: @escaping @Sendable (String) -> Void = { _ in },
        maxBytes: Int = TestLog.maxBytes
    ) {
        self.folder = folder
        self.clock = clock
        self.sink = sink
        limit = maxBytes
        eventsName = "events-\(clock.stamp()).jsonl"
    }

    /// The first line of a log.
    public func start(version: String, device: String, sdk: String) {
        event("start", [("version", .string(version)), ("device", .string(device)), ("sdk", .string(sdk))])
    }

    public func event(_ type: String, _ fields: [(String, LogValue)]) {
        var line: [(String, OrderedJson)] = [
            ("ns", .int(clock.nanos())), ("ms", .int(clock.millis())), ("type", .string(type)),
        ]
        line += fields.map { ($0.0, json($0.1)) }
        let text = OrderedJson.object(line).text
        // Each line goes straight to the system, so nothing waits to be flushed if the app is killed.
        queue.async { self.write(text) }
    }

    /// One row of the motion file, opening a new file when none is open: acceleration (m/s²) and rotation (rad/s).
    public func motion(ns: Int64, gyroNs: Int64, values: [Double]) {
        queue.async {
            if self.closed { return }
            self.rows += "\(ns),\(gyroNs)," + values.map { "\(Float($0))" }.joined(separator: ",") + "\n"
            self.rowCount += 1
            if self.rowCount >= Self.rowsAtOnce { self.writeRows() }
        }
    }

    /// The sensors stopped: the next row starts a new file.
    public func motionStop() {
        queue.async { self.closeMotion() }
    }

    /// Waits until everything handed over so far is in the files.
    public func flush() {
        queue.sync {
            writeRows()
            try? events?.synchronize()
            try? motion?.synchronize()
        }
    }

    /// Removes all the files; later writes start new ones.
    public func delete() {
        queue.sync {
            closeFile()
            closeMotion()
            Self.delete(folder)
            total = nil
        }
    }

    public func close() {
        queue.async {
            self.closeFile()
            self.closeMotion()
            self.closed = true
        }
    }

    /// Takes over a file of the watch, named apart from the phone's own.
    public func importWatchFile(_ file: URL) {
        queue.sync {
            Self.importWatch(file, into: folder, limit: limit)
            total = nil
        }
    }

    /// The files of the log in `folder`, newest first.
    public static func files(_ folder: URL) -> [URL] {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
        return names
            .compactMap { name in parts(name).map { (name, $0.stamp) } }
            .sorted { ($0.1, $0.0) > ($1.1, $1.0) }
            .map { folder.appendingPathComponent($0.0) }
    }

    public static func delete(_ folder: URL) {
        for file in files(folder) { try? FileManager.default.removeItem(at: file) }
    }

    /// The same as `importWatchFile` while the test mode is off.
    static func importWatch(_ file: URL, into folder: URL, limit: Int = TestLog.maxBytes) {
        guard let (kind, stamp, type) = parts(file.lastPathComponent) else { return }
        let target = folder.appendingPathComponent("\(kind)-\(stamp)-watch.\(type)")
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? FileManager.default.removeItem(at: target)
        if size(folder) + length(file) > limit { return }
        try? FileManager.default.copyItem(at: file, to: target)
        prune(folder, keep: target)
    }

    private static func parts(_ name: String) -> (kind: String, stamp: String, type: String)? {
        name.wholeMatch(of: #/(events|motion)-([0-9]{8}-[0-9]{6})(?:-watch)?\.(jsonl|csv)/#)
            .map { (String($0.output.1), String($0.output.2), String($0.output.3)) }
    }

    private static func length(_ file: URL) -> Int {
        (try? FileManager.default.attributesOfItem(atPath: file.path))?[.size] as? Int ?? 0
    }

    private static func size(_ folder: URL) -> Int {
        files(folder).reduce(0) { $0 + length($1) }
    }

    /// Keeps the newest files, `keep` among them. Gives the bytes removed.
    @discardableResult
    private static func prune(_ folder: URL, keep: URL) -> Int {
        let others = files(folder).filter { $0.lastPathComponent != keep.lastPathComponent }
        var removed = 0
        for file in others.dropFirst(maxFiles - 1) {
            let bytes = length(file)
            if (try? FileManager.default.removeItem(at: file)) != nil { removed += bytes }
        }
        return removed
    }

    private func json(_ value: LogValue) -> OrderedJson {
        switch value {
        case .string(let v): .string(v)
        case .int(let v): .int(v)
        case .double(let v): .double(v)
        case .bool(let v): .bool(v)
        case .null: .null
        }
    }

    private func write(_ text: String) {
        if closed { return }
        sink(text)
        if events == nil { events = open(eventsName) }
        if let handle = events, !append(text + "\n", to: handle) { closeFile() }
    }

    private func writeRows() {
        if rows.isEmpty { return }
        let text = rows
        rows = ""
        rowCount = 0
        if motion == nil {
            motion = open("motion-\(clock.stamp()).csv")
            // A new file; one of the same second goes on.
            if let handle = motion, (try? handle.offset()) == 0, !append(Self.motionHeader, to: handle) {
                closeMotion()
            }
        }
        if let handle = motion, !append(text, to: handle) { closeMotion() }
    }

    /// False when it failed. Past the limit it is dropped.
    private func append(_ text: String, to handle: FileHandle) -> Bool {
        let bytes = Data(text.utf8)
        if currentSize() + bytes.count > limit { return true }
        do {
            try handle.write(contentsOf: bytes)
            total = currentSize() + bytes.count
            return true
        } catch {
            return false
        }
    }

    private func open(_ name: String) -> FileHandle? {
        if currentSize() >= limit { return nil }
        let file = folder.appendingPathComponent(name)
        let manager = FileManager.default
        try? manager.createDirectory(at: folder, withIntermediateDirectories: true)
        if !manager.fileExists(atPath: file.path), !manager.createFile(atPath: file.path, contents: nil) {
            return nil
        }
        guard let handle = try? FileHandle(forWritingTo: file), (try? handle.seekToEnd()) != nil else { return nil }
        total = currentSize() - Self.prune(folder, keep: file)
        return handle
    }

    private func currentSize() -> Int {
        if let total { return total }
        let size = Self.size(folder)
        total = size
        return size
    }

    private func closeFile() {
        try? events?.close()
        events = nil
    }

    private func closeMotion() {
        writeRows()
        try? motion?.close()
        motion = nil
    }
}

extension EventLogging {
    /// Something failed (HealthKit, WatchConnectivity, CoreBluetooth, the web view).
    public func error(where place: String, message: String) {
        event("error", [("where", .string(place)), ("message", .string(message))])
    }
}
