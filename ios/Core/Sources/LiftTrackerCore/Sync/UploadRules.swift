// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// How an HTTP status code of the backend is read (docs/api.md).
public enum HttpOutcome: Equatable, Sendable {
    case ok, conflict, unauthorized, clientError, serverError
}

/// Why an upload did not complete.
public enum UploadError: String, Codable, Sendable {
    case unreachable, server, unauthorized, rejected

    public var retryable: Bool { self == .unreachable || self == .server }
}

/// Result of the "test connection" call.
public enum ConnectionStatus: Equatable, Sendable {
    case ok, unauthorized, unreachable, other
}

/// Pure decisions of the uploads: status code mapping.
public enum UploadRules {
    public static func classify(_ code: Int) -> HttpOutcome {
        switch code {
        case 200...299: .ok
        case 409: .conflict
        case 401: .unauthorized
        case 500...: .serverError
        default: .clientError
        }
    }

    /// Error of a document PUT (workout, cardio session), or nil when done. A 409 means the server keeps a
    /// newer copy: not an error.
    public static func workoutError(_ code: Int) -> UploadError? {
        switch classify(code) {
        case .ok, .conflict: nil
        case .unauthorized: .unauthorized
        case .clientError: .rejected
        case .serverError: .server
        }
    }

    public static func connectionStatus(_ code: Int) -> ConnectionStatus {
        switch classify(code) {
        case .ok: .ok
        case .unauthorized: .unauthorized
        default: .other
        }
    }
}
