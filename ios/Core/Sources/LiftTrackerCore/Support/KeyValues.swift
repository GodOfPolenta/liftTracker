// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Small settings that outlive the app; `nil` removes a value.
public protocol KeyValues: AnyObject {
    func string(_ key: String) -> String?
    func set(_ key: String, _ value: String?)
}

/// For tests, and where nothing has to be kept.
public final class MemoryKeyValues: KeyValues {
    private var values: [String: String] = [:]

    public init() {}

    public func string(_ key: String) -> String? { values[key] }

    public func set(_ key: String, _ value: String?) { values[key] = value }
}
