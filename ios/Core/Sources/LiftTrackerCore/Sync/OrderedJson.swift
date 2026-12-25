// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// JSON text with the keys in the order given.
enum OrderedJson {
    case string(String)
    case int(Int64)
    case double(Double)
    case bool(Bool)
    case null
    case array([OrderedJson])
    case object([(String, OrderedJson)])
    /// Text that already is JSON.
    case raw(String)

    var text: String {
        switch self {
        case .string(let value): Self.quote(value)
        case .int(let value): String(value)
        // JSON has no infinity and no NaN.
        case .double(let value): value.isFinite ? "\(value)" : "null"
        case .bool(let value): value ? "true" : "false"
        case .null: "null"
        case .array(let items): "[" + items.map(\.text).joined(separator: ",") + "]"
        case .object(let fields):
            "{" + fields.map { Self.quote($0.0) + ":" + $0.1.text }.joined(separator: ",") + "}"
        case .raw(let json): json
        }
    }

    static func quote(_ value: String) -> String {
        var out = "\""
        for scalar in value.unicodeScalars {
            switch scalar {
            case "\"": out += "\\\""
            case "\\": out += "\\\\"
            case "\n": out += "\\n"
            case "\r": out += "\\r"
            case "\t": out += "\\t"
            default:
                if scalar.value < 0x20 {
                    out += "\\u" + String(format: "%04x", Int(scalar.value))
                } else {
                    out.unicodeScalars.append(scalar)
                }
            }
        }
        return out + "\""
    }
}
