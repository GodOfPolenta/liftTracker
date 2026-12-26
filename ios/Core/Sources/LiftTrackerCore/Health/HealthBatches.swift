// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Body of one `POST /api/v1/health/records`.
public struct HealthRequest: Equatable, Sendable {
    public let json: String
    public let records: Int
    public let deletions: Int
}

public struct HealthRequests: Equatable, Sendable {
    public let requests: [HealthRequest]
    /// Records left out: refused by `HealthRules` or too big for any request.
    public let skipped: Int
}

/// Splits a delta into requests of at most 1000 entries and 2 MB each.
public enum HealthBatches {
    public static let maxEntries = 1000
    public static let maxBytes = 2 * 1024 * 1024

    public static func of(
        _ delta: HealthDelta,
        maxEntries: Int = HealthBatches.maxEntries,
        maxBytes: Int = HealthBatches.maxBytes
    ) -> HealthRequests {
        var batch = Batch(maxEntries: maxEntries, maxBytes: maxBytes)
        var skipped = 0
        for raw in delta.records {
            let json = HealthRules.sanitize(raw).map(HealthJson.record)
            if json.map({ batch.add($0, deletion: false) }) != true { skipped += 1 }
        }
        for id in delta.deletedIds { _ = batch.add(OrderedJson.quote(id), deletion: true) }
        batch.flush()
        return HealthRequests(requests: batch.done, skipped: skipped)
    }

    private struct Batch {
        static let head = "{\"records\":["
        static let middle = "],\"deleted_ids\":["
        static let tail = "]}"
        static let envelope = head.utf8.count + middle.utf8.count + tail.utf8.count

        let maxEntries: Int
        let maxBytes: Int
        var done: [HealthRequest] = []
        var records: [String] = []
        var deletions: [String] = []
        var bytes = Batch.envelope

        /// False when the entry does not fit even an empty request.
        mutating func add(_ json: String, deletion: Bool) -> Bool {
            // One more byte for the separating comma.
            let size = json.utf8.count + 1
            if Batch.envelope + size > maxBytes { return false }
            if records.count + deletions.count >= maxEntries || bytes + size > maxBytes { flush() }
            if deletion { deletions.append(json) } else { records.append(json) }
            bytes += size
            return true
        }

        mutating func flush() {
            if records.isEmpty && deletions.isEmpty { return }
            let json = Batch.head + records.joined(separator: ",") + Batch.middle
                + deletions.joined(separator: ",") + Batch.tail
            done.append(HealthRequest(json: json, records: records.count, deletions: deletions.count))
            records = []
            deletions = []
            bytes = Batch.envelope
        }
    }
}
