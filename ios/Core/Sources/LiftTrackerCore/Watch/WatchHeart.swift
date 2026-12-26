// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

// Heart rate of `docs/watch-protocol.md`: samples, their buffer on the watch and the live value.

/// The mean heart rate of one window; `time` is its start, Unix time in seconds.
public struct HeartSample: Equatable, Sendable {
    public var time: Int64
    public var bpm: Double

    public init(time: Int64, bpm: Double) {
        self.time = time
        self.bpm = bpm
    }
}

/// Averages readings into windows of 5 s aligned to Unix time. The samples it returns have strictly increasing
/// times, after `lastTime` too: what is read in a window not later than the last one, after the clock was set
/// back, is left out.
public struct HeartSampler: Sendable {
    public static let windowS: Int64 = 5
    public static let windowMs: Int64 = windowS * 1_000

    private var lastTime: Int64
    private var window: Int64 = 0
    private var sum = 0.0
    private var count = 0

    public init(lastTime: Int64 = 0) { self.lastTime = lastTime }

    /// A valid reading; returns the sample of the window it closes, if any.
    public mutating func add(atMs: Int64, bpm: Double) -> HeartSample? {
        guard bpm > 0, bpm.isFinite else { return nil }
        let start = windowOf(atMs)
        let closed = start != window ? finish() : nil
        window = start
        sum += bpm
        count += 1
        return closed
    }

    /// The sample of the open window once it is over at `nowMs`.
    public mutating func flush(nowMs: Int64) -> HeartSample? {
        windowOf(nowMs) != window ? finish() : nil
    }

    /// Closes the open window now, for the end of a workout.
    public mutating func finish() -> HeartSample? {
        if count == 0 { return nil }
        let sample = HeartSample(time: window, bpm: (sum / Double(count) * 10 + 0.5).rounded(.down) / 10)
        sum = 0
        count = 0
        if sample.time <= lastTime { return nil }
        lastTime = sample.time
        return sample
    }

    private func windowOf(_ ms: Int64) -> Int64 {
        let whole = ms / HeartSampler.windowMs
        return (ms % HeartSampler.windowMs < 0 ? whole - 1 : whole) * HeartSampler.windowS
    }
}

private let nanosPerMs: Int64 = 1_000_000
private let maxAgeMs: Int64 = 10 * 60 * 1_000

/// How long ago a sensor event was measured, both times since boot. The system may hold readings back while the
/// screen is off and deliver them together. An age that cannot be true, from another clock, counts as 0.
public func readingAgeMs(eventNs: Int64, nowNs: Int64) -> Int64 {
    let age = (nowNs - eventNs) / nanosPerMs
    return (0...maxAgeMs).contains(age) ? age : 0
}

public struct HeartEntry: Equatable, Sendable {
    public var workout: String
    public var sample: HeartSample

    public init(workout: String, sample: HeartSample) {
        self.workout = workout
        self.sample = sample
    }
}

/// The samples not yet acknowledged, oldest first, and the time of the newest one ever taken. Stored as one line
/// per sample, so a new one is only appended (`line`); `serialise` writes the whole of it again.
public struct HeartBuffer: Equatable, Sendable {
    public static let maxSamples = Int(12 * 60 * 60 / HeartSampler.windowS)
    public static let maxPerMessage = 720

    public private(set) var lastTime: Int64
    public private(set) var entries: [HeartEntry]

    public init(lastTime: Int64 = 0, entries: [HeartEntry] = []) {
        self.lastTime = lastTime
        self.entries = entries
    }

    /// Ignores a sample not later than `lastTime`; beyond 12 hours of samples the oldest go.
    public func add(workout: String, sample: HeartSample) -> HeartBuffer {
        var next = self
        next.append(workout: workout, sample: sample)
        return next
    }

    /// `add` in place.
    public mutating func append(workout: String, sample: HeartSample) {
        guard sample.time > lastTime else { return }
        lastTime = sample.time
        entries.append(HeartEntry(workout: workout, sample: sample))
        if entries.count > HeartBuffer.maxSamples { entries.removeFirst(entries.count - HeartBuffer.maxSamples) }
    }

    /// Drops the samples up to `time`, as `heart_acks` says; nil keeps everything.
    public func acknowledge(_ time: Int64?) -> HeartBuffer {
        guard let time else { return self }
        return HeartBuffer(lastTime: max(lastTime, time), entries: entries.filter { $0.sample.time > time })
    }

    /// The next message: the oldest samples, of one workout only, so that acknowledging its last one drops
    /// nothing unsent. Nil when there is nothing to send.
    public func message(watch: String) -> String? {
        guard let workout = entries.first?.workout else { return nil }
        let batch = entries.prefix { $0.workout == workout }.prefix(HeartBuffer.maxPerMessage)
        return WatchJSON.object([
            ("schema", .string(WatchProtocol.heartSchema)),
            ("watch", .string(watch)),
            ("workout", .string(workout)),
            ("samples", .array(batch.map { .array([.int($0.sample.time), .plain($0.sample.bpm)]) })),
        ]).text
    }

    /// Everything, for storage.
    public func serialise() -> String {
        "[\(lastTime)]\n" + entries.map(HeartBuffer.line).joined()
    }

    /// The stored line of one sample, with its end of line.
    public static func line(_ entry: HeartEntry) -> String {
        WatchJSON.array([.int(entry.sample.time), .plain(entry.sample.bpm), .string(entry.workout)]).text + "\n"
    }

    /// Reads what `serialise` and `line` wrote; a broken line, as after a kill while writing, is skipped.
    public static func parse(_ text: String) -> HeartBuffer {
        var lastTime: Int64 = 0
        var entries: [HeartEntry] = []
        for line in text.split(separator: "\n") {
            guard let value = WatchJSON.parse(String(line)), let fields = try? value.items(),
                  let time = fields.first?.longValue else { continue }
            if fields.count == 1 {
                lastTime = max(lastTime, time)
                continue
            }
            guard fields.count >= 3, let bpm = fields[1].doubleValue, case let .string(workout) = fields[2],
                  time > (entries.last?.sample.time ?? Int64.min) else { continue }
            entries.append(HeartEntry(workout: workout, sample: HeartSample(time: time, bpm: bpm)))
        }
        let newest = entries.last?.sample.time ?? 0
        return HeartBuffer(lastTime: max(lastTime, newest), entries: Array(entries.suffix(maxSamples)))
    }
}

/// The live value: the latest reading, for the phone; never stored or repeated.
public struct LiveReading: Equatable, Sendable {
    public var bpm: Int
    public var atMs: Int64

    public init(bpm: Int, atMs: Int64) {
        self.bpm = bpm
        self.atMs = atMs
    }
}

public enum WatchLive {
    public static func message(watch: String, reading: LiveReading) -> String {
        WatchJSON.object([
            ("schema", .string(WatchProtocol.liveSchema)),
            ("watch", .string(watch)),
            ("bpm", .int(Int64(reading.bpm))),
            ("at_ms", .int(reading.atMs)),
        ]).text
    }

    /// Nil for any other message.
    public static func parse(_ json: String) -> LiveReading? {
        guard let root = try? WatchJSON.parse(json)?.fields(),
              (try? root.text("schema")) == WatchProtocol.liveSchema,
              let bpm = try? root.number("bpm"),
              let atMs = root.value("at_ms")?.longValue else { return nil }
        return LiveReading(bpm: Int(clamping: wholeNumber((bpm + 0.5).rounded(.down))), atMs: atMs)
    }
}
