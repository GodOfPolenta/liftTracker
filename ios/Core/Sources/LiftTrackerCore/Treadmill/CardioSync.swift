// SPDX-License-Identifier: AGPL-3.0-or-later

/// The HTTP call of the upload, `PUT /api/v1/cardio/{id}`.
@MainActor
public protocol CardioUploading: AnyObject {
    /// `completion` gets the HTTP status code, or nil when the server cannot be reached. It must
    /// be called exactly once, on a timeout too.
    func putCardio(id: String, json: String, completion: @escaping @MainActor (_ status: Int?) -> Void)
}

/// Why an upload did not complete (docs/api.md).
public enum CardioUploadError: Equatable, Sendable {
    case unreachable, server, unauthorized, rejected

    /// Nil when done. A 409 means the server keeps a newer copy, which is as good as uploaded.
    public static func of(_ status: Int) -> CardioUploadError? {
        switch status {
        case 200...299, 409: nil
        case 401: .unauthorized
        case 500...: .server
        default: .rejected
        }
    }
}

public struct CardioList: Equatable, Sendable {
    public var sessions: [LocalCardio] = []
    /// Why the last upload failed, nil when it did not.
    public var error: CardioUploadError?
}

/// The saved sessions and their upload to the backend; without a server they just stay local.
@MainActor
public final class CardioSync {
    private let store: CardioStoring
    private let server: @MainActor () -> CardioUploading?
    private var waiting: [@MainActor () -> Void] = []
    private var running = false

    public private(set) var list: CardioList {
        didSet { if list != oldValue { onChange?(list) } }
    }
    public var onChange: (@MainActor (CardioList) -> Void)?

    /// `server` gives nil while none is set up.
    public init(store: CardioStoring, server: @escaping @MainActor () -> CardioUploading?) {
        self.store = store
        self.server = server
        list = CardioList(sessions: store.sessions())
    }

    public func refresh() { list.sessions = store.sessions() }

    /// Removes the local copy only.
    public func delete(_ id: String) {
        store.delete(id)
        refresh()
    }

    /// Sends every saved session the server does not have yet. One run at a time: a call during a
    /// run is served after it.
    public func syncPending(completion: (@MainActor () -> Void)? = nil) {
        waiting.append(completion ?? {})
        if !running { runNext() }
    }

    private func runNext() {
        if waiting.isEmpty { return }
        running = true
        let completion = waiting.removeFirst()
        let done: @MainActor () -> Void = {
            self.running = false
            completion()
            if !self.running { self.runNext() }
        }
        guard let api = server() else {
            done()
            return
        }
        let ids = store.sessions().filter { !$0.uploaded }.reversed().map(\.header.id)
        send(api, ids[...], failure: nil, done: done)
    }

    private func send(
        _ api: CardioUploading,
        _ ids: ArraySlice<String>,
        failure: CardioUploadError?,
        done: @escaping @MainActor () -> Void
    ) {
        guard let id = ids.first else {
            list.error = failure
            done()
            return
        }
        let rest = ids.dropFirst()
        // Deleted while the others were being sent.
        guard let json = store.json(id) else {
            send(api, rest, failure: failure, done: done)
            return
        }
        api.putCardio(id: id, json: json) { status in
            var error: CardioUploadError? = .unreachable
            if let status { error = CardioUploadError.of(status) }
            if error == nil {
                self.store.markUploaded(id)
                self.refresh()
            }
            // The others would fail the same way; a rejected one does not stop them.
            let stop = error != nil && error != .rejected
            self.send(api, stop ? [] : rest, failure: error ?? failure, done: done)
        }
    }
}
