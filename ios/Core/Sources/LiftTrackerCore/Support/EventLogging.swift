// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A value of a test mode line (docs/test-mode.md).
public enum LogValue: Equatable, Sendable {
    case string(String)
    case int(Int64)
    case double(Double)
    case bool(Bool)
    case null

    public static func of(_ value: String?) -> LogValue { value.map(LogValue.string) ?? .null }
    public static func of(_ value: Int?) -> LogValue { value.map { .int(Int64($0)) } ?? .null }
    public static func of(_ value: Int64?) -> LogValue { value.map(LogValue.int) ?? .null }
    public static func of(_ value: Double?) -> LogValue { value.map(LogValue.double) ?? .null }
    public static func of(_ value: Bool?) -> LogValue { value.map(LogValue.bool) ?? .null }
}

/// Where test mode writes what happened. Without test mode there is none.
public protocol EventLogging: AnyObject {
    /// `fields` keep their order in the line.
    func event(_ type: String, _ fields: [(String, LogValue)])
}
