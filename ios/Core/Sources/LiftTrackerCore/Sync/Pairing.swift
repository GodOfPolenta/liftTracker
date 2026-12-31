// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// The pairing code of docs/api.md, "Access": 8 Crockford base32 characters.
public enum PairingCode {
    private static let length = 8
    private static let alphabet = Set("0123456789ABCDEFGHJKMNPQRSTVWXYZ")

    /// Drops spaces and dashes, any case, O is 0, I and L are 1; nil when it is not a code.
    public static func normalize(_ raw: String) -> String? {
        let code = raw
            .filter { !$0.isWhitespace && $0 != "-" }
            .uppercased()
            .replacingOccurrences(of: "O", with: "0")
            .replacingOccurrences(of: "I", with: "1")
            .replacingOccurrences(of: "L", with: "1")
        return code.count == length && code.allSatisfy(alphabet.contains) ? code : nil
    }
}

/// What a `lifttracker://pair` link asks for (docs/api.md, "Access").
public struct PairingLink: Equatable, Sendable, CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {
    public let server: String
    public let code: String

    /// `lifttracker://pair?server=<percent-encoded address>&code=<code>`; nil for anything malformed.
    public init?(_ link: String) {
        let maxLength = 2048
        guard link.utf8.count <= maxLength,
              let start = link.prefixMatch(of: #/lifttracker://pair/?\?/#.ignoresCase()),
              let values = Self.parameters(link[start.range.upperBound...]),
              // An address with a name before `@` could pass for another host: `normalize` refuses it.
              let server = values["server"].flatMap(ServerUrl.normalize),
              let code = values["code"].flatMap(PairingCode.normalize)
        else { return nil }
        self.server = server
        self.code = code
    }

    /// The decoded parameters; nil when one is repeated or badly encoded, or when something follows them.
    private static func parameters(_ query: Substring) -> [String: String]? {
        guard !query.contains("#") else { return nil }
        var values: [String: String] = [:]
        for part in query.split(separator: "&", omittingEmptySubsequences: false) {
            let pair = part.split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false)
            guard pair.count == 2, let value = String(pair[1]).removingPercentEncoding,
                  values.updateValue(value, forKey: String(pair[0])) == nil
            else { return nil }
        }
        return values
    }

    // The default text would print the code.
    public var description: String { "PairingLink(server=\(server), code=***)" }
    public var debugDescription: String { description }
    public var customMirror: Mirror { Mirror(self, children: ["server": server]) }
}

/// What the code field of the server settings holds.
public enum Credential: Equatable, Sendable, CustomStringConvertible, CustomDebugStringConvertible {
    case token(String)
    case code(String)

    public static func isToken(_ text: String) -> Bool { text.hasPrefix("lt_") }

    /// Spaces and line ends that came with a pasted token are dropped.
    public static func read(_ text: String) -> Credential? {
        let clean = text.filter { !$0.isWhitespace }
        if isToken(clean) { return .token(clean) }
        return PairingCode.normalize(clean).map(Credential.code)
    }

    // The default text would print the secret.
    public var description: String {
        switch self {
        case .token: "Token(***)"
        case .code: "Code(***)"
        }
    }

    public var debugDescription: String { description }
}

/// How `POST /api/v1/pairings/claim` ended.
public enum ClaimResult: Equatable, Sendable, CustomStringConvertible, CustomDebugStringConvertible {
    case connected(token: String)
    /// Unknown, used or expired.
    case wrongCode
    case tooManyAttempts
    /// The address answers, but has no pairing codes.
    case serverTooOld
    case unreachable
    case unexpected(Int)

    // The default text would print the token.
    public var description: String {
        switch self {
        case .connected: "Connected(token=***)"
        case .wrongCode: "WrongCode"
        case .tooManyAttempts: "TooManyAttempts"
        case .serverTooOld: "ServerTooOld"
        case .unreachable: "Unreachable"
        case let .unexpected(code): "Unexpected(\(code))"
        }
    }

    public var debugDescription: String { description }
}

/// Body and answer of the claim call (docs/api.md, "Access").
public enum PairingClaim {
    public static let path = "/api/v1/pairings/claim"

    private struct Body: Encodable {
        let code: String
        let label: String
    }

    private struct Connected: Decodable {
        struct User: Decodable { let name: String }
        let token: String
        let user: User
    }

    private struct Failure: Decodable { let error: String }

    static func requestBody(code: String, label: String) -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        return (try? encoder.encode(Body(code: code, label: label))) ?? Data()
    }

    /// `httpCode` is nil when the server could not be reached.
    static func read(httpCode: Int?, body: Data?) -> ClaimResult {
        guard let httpCode else { return .unreachable }
        let body = body ?? Data()
        switch httpCode {
        case 200...299:
            guard let answer = try? JSONDecoder().decode(Connected.self, from: body),
                  !answer.token.isEmpty, !answer.user.name.isEmpty
            else { return .unexpected(httpCode) }
            return .connected(token: answer.token)
        case 404 where (try? JSONDecoder().decode(Failure.self, from: body))?.error == "wrong_code":
            return .wrongCode
        case 404, 405: return .serverTooOld
        case 429: return .tooManyAttempts
        default: return .unexpected(httpCode)
        }
    }
}
