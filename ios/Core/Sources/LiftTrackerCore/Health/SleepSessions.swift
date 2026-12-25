// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// One sleep sample kept to put its session together again when more arrive or some are deleted.
public struct SleepSample: Codable, Equatable, Sendable {
    public var id: String
    public var start: Date
    public var end: Date
    public var utcOffsetSeconds: Int
    public var source: String?
    public var category: Int

    public init(id: String, start: Date, end: Date, utcOffsetSeconds: Int, source: String?, category: Int) {
        self.id = id
        self.start = start
        self.end = end
        self.utcOffsetSeconds = utcOffsetSeconds
        self.source = source
        self.category = category
    }
}

/// HealthKit has one sample per sleep stage, the backend one record per night with its stages (the day of
/// a record is the one it ends on). Samples of one source with less than an hour between them are a session.
public enum SleepSessions {
    static let maxGap: TimeInterval = 3600
    /// Samples of sessions that ended longer ago are forgotten; what was sent stays on the server.
    static let keep: TimeInterval = 45 * 86_400

    /// The records of these samples. "In bed" is no sleep and is left out.
    public static func records(_ samples: [SleepSample]) -> [HealthRecord] {
        let asleep = samples.filter { HealthNames.sleepStageType($0.category) != nil && $0.end >= $0.start }
        return Dictionary(grouping: asleep) { $0.source ?? "" }
            .sorted { $0.key < $1.key }
            .flatMap { sessions($0.value).map(record) }
    }

    static func pruned(_ samples: [SleepSample], now: Date) -> [SleepSample] {
        Dictionary(grouping: samples) { $0.source ?? "" }
            .sorted { $0.key < $1.key }
            .flatMap { sessions($0.value) }
            .filter { session in session.contains { $0.end >= now - keep } }
            .flatMap { $0 }
    }

    private static func sessions(_ samples: [SleepSample]) -> [[SleepSample]] {
        var result: [[SleepSample]] = []
        var reached = Date.distantPast
        for sample in samples.sorted(by: { ($0.start, $0.id) < ($1.start, $1.id) }) {
            if result.isEmpty || sample.start.timeIntervalSince(reached) > maxGap {
                result.append([sample])
                reached = sample.end
            } else {
                result[result.count - 1].append(sample)
                reached = max(reached, sample.end)
            }
        }
        return result
    }

    private static func record(_ session: [SleepSample]) -> HealthRecord {
        let first = session[0]
        let last = session.dropFirst().reduce(first) { $1.end > $0.end ? $1 : $0 }
        let stages = session.compactMap { sample -> SleepStage? in
            HealthNames.sleepStageType(sample.category).map {
                SleepStage(
                    stage: $0,
                    startAt: HealthInstant(sample.start, offsetSeconds: sample.utcOffsetSeconds),
                    endAt: HealthInstant(sample.end, offsetSeconds: sample.utcOffsetSeconds))
            }
        }
        return HealthRecord(
            id: "sleep." + first.id,
            type: .sleep,
            startAt: HealthInstant(first.start, offsetSeconds: first.utcOffsetSeconds),
            endAt: HealthInstant(last.end, offsetSeconds: last.utcOffsetSeconds),
            source: first.source,
            data: .sleep(stages))
    }
}
