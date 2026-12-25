// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// One change reported by the health store.
public enum HealthChange: Equatable, Sendable {
    case upsert(HealthRecord)
    case delete(String)
}

/// What to send: records to store and ids to remove, with no id in both.
public struct HealthDelta: Equatable, Sendable {
    public var records: [HealthRecord]
    public var deletedIds: [String]

    public init(records: [HealthRecord] = [], deletedIds: [String] = []) {
        self.records = records
        self.deletedIds = deletedIds
    }

    /// Folds changes given in order: the last change of an id wins.
    public static func of(_ changes: [HealthChange]) -> HealthDelta {
        func id(_ change: HealthChange) -> String {
            switch change {
            case .upsert(let record): record.id
            case .delete(let id): id
            }
        }
        var last: [String: Int] = [:]
        for (index, change) in changes.enumerated() { last[id(change)] = index }
        var delta = HealthDelta()
        for (index, change) in changes.enumerated() where last[id(change)] == index {
            switch change {
            case .upsert(let record): delta.records.append(record)
            case .delete(let deleted): delta.deletedIds.append(deleted)
            }
        }
        return delta
    }
}
