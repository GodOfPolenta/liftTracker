// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// A JSON value of the watch messages. Numbers keep their text, so they are read as strictly as in the Kotlin.
/// Objects built here keep the order of their keys.
indirect enum WatchJSON {
    case null
    case bool(Bool)
    case number(String)
    case string(String)
    case array([WatchJSON])
    case object([(String, WatchJSON)])

    static func int(_ value: Int64) -> WatchJSON { .number(String(value)) }

    /// Whole numbers are written without a decimal part, as the web app does.
    static func plain(_ value: Double) -> WatchJSON {
        guard value.isFinite else { return .null }
        if value == value.rounded(), abs(value) < 9e18 { return .number(String(Int64(value))) }
        return .number("\(value)")
    }

    // MARK: Writing

    var text: String {
        var out = ""
        write(&out)
        return out
    }

    private func write(_ out: inout String) {
        switch self {
        case .null: out += "null"
        case let .bool(value): out += value ? "true" : "false"
        case let .number(raw): out += raw
        case let .string(value): WatchJSON.quote(value, &out)
        case let .array(items):
            out += "["
            for (index, item) in items.enumerated() {
                if index > 0 { out += "," }
                item.write(&out)
            }
            out += "]"
        case let .object(fields):
            out += "{"
            for (index, field) in fields.enumerated() {
                if index > 0 { out += "," }
                WatchJSON.quote(field.0, &out)
                out += ":"
                field.1.write(&out)
            }
            out += "}"
        }
    }

    static func quote(_ value: String, _ out: inout String) {
        out += "\""
        for scalar in value.unicodeScalars {
            switch scalar {
            case "\"": out += "\\\""
            case "\\": out += "\\\\"
            case "\n": out += "\\n"
            case "\r": out += "\\r"
            case "\t": out += "\\t"
            case "\u{8}": out += "\\b"
            case "\u{c}": out += "\\f"
            default:
                if scalar.value < 0x20 {
                    out += "\\u" + String(format: "%04x", scalar.value)
                } else {
                    out.unicodeScalars.append(scalar)
                }
            }
        }
        out += "\""
    }

    // MARK: Reading

    /// Nil when `text` is not one JSON value.
    static func parse(_ text: String) -> WatchJSON? {
        var parser = Parser(bytes: Array(text.utf8))
        guard let value = parser.value(depth: 0) else { return nil }
        parser.skipSpace()
        return parser.index == parser.bytes.count ? value : nil
    }

    private struct Parser {
        /// Far deeper than any message; keeps a broken one from overflowing the stack.
        static let maxDepth = 64

        let bytes: [UInt8]
        var index = 0

        mutating func skipSpace() {
            while index < bytes.count, [0x20, 0x09, 0x0A, 0x0D].contains(bytes[index]) { index += 1 }
        }

        mutating func take(_ character: Character) -> Bool {
            skipSpace()
            guard index < bytes.count, bytes[index] == character.asciiValue else { return false }
            index += 1
            return true
        }

        mutating func value(depth: Int) -> WatchJSON? {
            skipSpace()
            guard depth < Parser.maxDepth, index < bytes.count else { return nil }
            switch bytes[index] {
            case UInt8(ascii: "{"):
                index += 1
                var fields: [(String, WatchJSON)] = []
                if take("}") { return .object(fields) }
                repeat {
                    skipSpace()
                    guard let key = string(), take(":"), let item = value(depth: depth + 1) else { return nil }
                    fields.append((key, item))
                } while take(",")
                return take("}") ? .object(fields) : nil
            case UInt8(ascii: "["):
                index += 1
                var items: [WatchJSON] = []
                if take("]") { return .array(items) }
                repeat {
                    guard let item = value(depth: depth + 1) else { return nil }
                    items.append(item)
                } while take(",")
                return take("]") ? .array(items) : nil
            case UInt8(ascii: "\""):
                return string().map(WatchJSON.string)
            default:
                return literal()
            }
        }

        mutating func literal() -> WatchJSON? {
            let start = index
            while index < bytes.count, !",]} \t\r\n".utf8.contains(bytes[index]) { index += 1 }
            let word = String(decoding: bytes[start..<index], as: UTF8.self)
            switch word {
            case "null": return .null
            case "true": return .bool(true)
            case "false": return .bool(false)
            default:
                let digits = word.utf8.allSatisfy { "0123456789+-.eE".utf8.contains($0) }
                guard digits, let first = word.first, first == "-" || first.isNumber, Double(word) != nil else {
                    return nil
                }
                return .number(word)
            }
        }

        mutating func string() -> String? {
            guard index < bytes.count, bytes[index] == UInt8(ascii: "\"") else { return nil }
            index += 1
            var out: [UInt8] = []
            while index < bytes.count {
                let byte = bytes[index]
                index += 1
                if byte == UInt8(ascii: "\"") { return String(decoding: out, as: UTF8.self) }
                if byte < 0x20 { return nil }
                if byte != UInt8(ascii: "\\") {
                    out.append(byte)
                    continue
                }
                guard index < bytes.count else { return nil }
                let escape = bytes[index]
                index += 1
                switch escape {
                case UInt8(ascii: "\""), UInt8(ascii: "\\"), UInt8(ascii: "/"): out.append(escape)
                case UInt8(ascii: "n"): out.append(0x0A)
                case UInt8(ascii: "r"): out.append(0x0D)
                case UInt8(ascii: "t"): out.append(0x09)
                case UInt8(ascii: "b"): out.append(0x08)
                case UInt8(ascii: "f"): out.append(0x0C)
                case UInt8(ascii: "u"):
                    guard let scalar = unicodeEscape() else { return nil }
                    out.append(contentsOf: String(Character(scalar)).utf8)
                default: return nil
                }
            }
            return nil
        }

        mutating func hex4() -> UInt32? {
            guard index + 4 <= bytes.count else { return nil }
            let digits = String(decoding: bytes[index..<index + 4], as: UTF8.self)
            guard digits.allSatisfy(\.isHexDigit), let code = UInt32(digits, radix: 16) else { return nil }
            index += 4
            return code
        }

        mutating func unicodeEscape() -> Unicode.Scalar? {
            guard let high = hex4() else { return nil }
            guard (0xD800...0xDFFF).contains(high) else { return Unicode.Scalar(high) }
            // A surrogate pair; a lone half becomes the replacement character.
            let back = index
            if high < 0xDC00, index + 2 <= bytes.count, bytes[index] == UInt8(ascii: "\\"),
               bytes[index + 1] == UInt8(ascii: "u") {
                index += 2
                if let low = hex4(), (0xDC00...0xDFFF).contains(low) {
                    return Unicode.Scalar(0x10000 + ((high - 0xD800) << 10) + (low - 0xDC00))
                }
                index = back
            }
            return "\u{FFFD}"
        }
    }
}

// Typed reads of the watch messages: a wrong type throws.

struct WatchFormatError: Error {
    let field: String
}

extension WatchJSON {
    func fields() throws -> [String: WatchJSON] {
        guard case let .object(fields) = self else { throw WatchFormatError(field: "object") }
        return Dictionary(fields, uniquingKeysWith: { _, last in last })
    }

    func items() throws -> [WatchJSON] {
        guard case let .array(items) = self else { throw WatchFormatError(field: "array") }
        return items
    }

    /// The text of a string, number or boolean.
    private var content: String? {
        switch self {
        case let .string(value): return value
        case let .number(raw): return raw
        case let .bool(value): return value ? "true" : "false"
        default: return nil
        }
    }

    var doubleValue: Double? { content.flatMap(Double.init) }

    var longValue: Int64? { content.flatMap { Int64($0) } }

    var boolValue: Bool? {
        switch content?.lowercased() {
        case "true": return true
        case "false": return false
        default: return nil
        }
    }
}

/// Times and counts beyond these are nonsense; keeping inside them, sums of them cannot overflow.
private let largestWhole = 9_007_199_254_740_992.0

/// Truncates towards zero, kept within ±2^53.
func wholeNumber(_ value: Double) -> Int64 {
    value.isNaN ? 0 : Int64(min(max(value, -largestWhole), largestWhole))
}

extension Dictionary where Key == String, Value == WatchJSON {
    func value(_ key: String) -> WatchJSON? {
        guard let value = self[key] else { return nil }
        if case .null = value { return nil }
        return value
    }

    func required(_ key: String) throws -> WatchJSON {
        guard let value = value(key) else { throw WatchFormatError(field: key) }
        return value
    }

    /// Nil when absent; throws when it is not a string.
    func text(_ key: String) throws -> String? {
        guard let value = value(key) else { return nil }
        guard case let .string(text) = value else { throw WatchFormatError(field: key) }
        return text
    }

    func requiredText(_ key: String) throws -> String {
        guard let text = try text(key) else { throw WatchFormatError(field: key) }
        return text
    }

    func number(_ key: String) throws -> Double? {
        guard let value = value(key) else { return nil }
        guard let number = value.doubleValue, number.isFinite else { throw WatchFormatError(field: key) }
        return number
    }

    func whole(_ key: String) throws -> Int64? { try number(key).map(wholeNumber) }

    func int(_ key: String) throws -> Int? { try whole(key).map { Int(clamping: Int32(clamping: $0)) } }

    func flag(_ key: String) throws -> Bool? {
        guard let value = value(key) else { return nil }
        guard let flag = value.boolValue else { throw WatchFormatError(field: key) }
        return flag
    }

    func requiredLong(_ key: String) throws -> Int64 {
        guard let number = value(key)?.longValue else { throw WatchFormatError(field: key) }
        return number
    }
}
