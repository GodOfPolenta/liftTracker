// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Result of a call: the HTTP status, or nil when the server could not be reached.
public struct HttpResult: Equatable, Sendable {
    public let code: Int?

    public init(code: Int?) {
        self.code = code
    }
}

/// Sends one request and gives the answer. It must not follow redirects.
public protocol HttpTransport: Sendable {
    func answer(to request: URLRequest) async throws -> (code: Int, body: Data)
}

/// The transport over URLSession. Nothing is cached and no cookie is kept.
public final class UrlSessionTransport: HttpTransport {
    private let session: URLSession

    public init() {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForResource = 120
        session = URLSession(configuration: configuration, delegate: RefuseRedirects(), delegateQueue: nil)
    }

    deinit { session.finishTasksAndInvalidate() }

    public func answer(to request: URLRequest) async throws -> (code: Int, body: Data) {
        let running = RunningTask()
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { continuation in
                let task = session.dataTask(with: request) { data, response, error in
                    if let http = response as? HTTPURLResponse {
                        continuation.resume(returning: (http.statusCode, data ?? Data()))
                    } else {
                        continuation.resume(throwing: error ?? URLError(.badServerResponse))
                    }
                }
                running.start(task)
            }
        } onCancel: {
            running.cancel()
        }
    }
}

/// A redirect would send the token to another address.
private final class RefuseRedirects: NSObject, URLSessionTaskDelegate, Sendable {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

private final class RunningTask: @unchecked Sendable {
    private let lock = NSLock()
    private var task: URLSessionTask?
    private var cancelled = false

    func start(_ task: URLSessionTask) {
        lock.lock()
        self.task = task
        let stop = cancelled
        lock.unlock()
        task.resume()
        if stop { task.cancel() }
    }

    func cancel() {
        lock.lock()
        cancelled = true
        let task = task
        lock.unlock()
        task?.cancel()
    }
}

/// Minimal client of docs/api.md. Nothing here logs or puts the token in a message.
public struct ApiClient: Sendable {
    private static let checkTimeout: TimeInterval = 10
    private static let uploadTimeout: TimeInterval = 60

    private let transport: HttpTransport

    public init(transport: HttpTransport = UrlSessionTransport()) {
        self.transport = transport
    }

    /// The status for the user and the HTTP code, when there was an answer.
    public func testConnection(_ config: ServerConfig) async -> (status: ConnectionStatus, code: Int?) {
        let result = await request(config, "GET", "/api/v1/workouts?limit=1", timeout: Self.checkTimeout)
        guard let code = result.code else { return (.unreachable, nil) }
        return (UploadRules.connectionStatus(code), code)
    }

    /// Trades a pairing code for a token; the only call without one. Neither is logged.
    public func claimPairing(server: String, code: String, label: String) async -> ClaimResult {
        guard var request = Self.request(server, "POST", PairingClaim.path, timeout: Self.checkTimeout) else {
            return .unreachable
        }
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = PairingClaim.requestBody(code: code, label: label)
        let answer = try? await transport.answer(to: request)
        return PairingClaim.read(httpCode: answer?.code, body: answer?.body)
    }

    /// `PUT /api/v1/cardio/{session_id}`.
    public func putCardio(_ config: ServerConfig, sessionId: String, json: String) async -> HttpResult {
        // The id is one part of the path, whatever it holds.
        let allowed = CharacterSet(charactersIn: "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_")
        guard !sessionId.isEmpty, sessionId.unicodeScalars.allSatisfy(allowed.contains) else {
            return HttpResult(code: 400)
        }
        return await request(config, "PUT", "/api/v1/cardio/\(sessionId)", body: Data(json.utf8))
    }

    /// `POST /api/v1/events`; `event` is a name of docs/automations.md.
    public func postEvent(_ config: ServerConfig, event: String) async -> HttpResult {
        await request(config, "POST", "/api/v1/events", body: Data(#"{"event": "\#(event)"}"#.utf8))
    }

    /// `POST /api/v1/health/records`.
    public func postHealthRecords(_ config: ServerConfig, json: String) async -> HttpResult {
        await request(config, "POST", "/api/v1/health/records", body: Data(json.utf8))
    }

    private func request(
        _ config: ServerConfig,
        _ method: String,
        _ path: String,
        body: Data? = nil,
        timeout: TimeInterval = ApiClient.uploadTimeout
    ) async -> HttpResult {
        guard var request = Self.request(config.url, method, path, timeout: timeout) else {
            return HttpResult(code: nil)
        }
        request.setValue("Bearer \(config.token)", forHTTPHeaderField: "Authorization")
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = body
        }
        return HttpResult(code: try? await transport.answer(to: request).code)
    }

    /// Without a token; nil when the address is not one of a server.
    private static func request(
        _ server: String, _ method: String, _ path: String, timeout: TimeInterval
    ) -> URLRequest? {
        var base = server
        while base.hasSuffix("/") { base.removeLast() }
        guard WebOrigin.of(base) != nil, let url = URL(string: base + path) else { return nil }
        var request = URLRequest(url: url, timeoutInterval: timeout)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return request
    }
}
