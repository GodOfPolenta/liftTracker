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
