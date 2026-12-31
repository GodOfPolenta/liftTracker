// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The server screen: address, code or token, test, save and remove.
@MainActor
final class ServerModel: ObservableObject {
    @Published var url = "" {
        didSet { if url != oldValue { edited(); urlInvalid = false } }
    }
    @Published var token = "" {
        didSet { if token != oldValue { edited(); tokenMissing = false } }
    }
    @Published var showToken = false
    @Published private(set) var urlInvalid = false
    /// Save was tapped without a code or a token.
    @Published private(set) var tokenMissing = false
    /// The code is being claimed.
    @Published private(set) var claiming = false
    @Published private(set) var claimFailure: ClaimResult?
    @Published private(set) var testing = false
    @Published private(set) var status: ConnectionStatus?
    /// HTTP status of an `other` result.
    @Published private(set) var httpCode: Int?
    @Published private(set) var saved = false
    /// Save would move to another address with changes still to send: asked first.
    @Published var askMove = false

    private let store: ServerSettingsStore
    private let onChanged: @MainActor () -> Void

    init(store: ServerSettingsStore, onChanged: @escaping @MainActor () -> Void) {
        self.store = store
        self.onChanged = onChanged
        if let config = store.config {
            url = config.url
            token = config.token
            saved = true
        }
    }

    var cleartextWarning: Bool { ServerUrl.needsCleartextWarning(url) }

    /// The server did not answer and is on the local network, which iOS may keep the app away from.
    var mayNeedLocalNetwork: Bool {
        (status == .unreachable || claimFailure == .unreachable) && ServerUrl.hostOf(url).map(ServerUrl.isPrivateHost) == true
    }

    /// A token stays hidden; a code is typed in the open.
    var hidesToken: Bool { Credential.isToken(token) && !showToken }

    /// A code cannot be tested without spending it.
    var showsTest: Bool { Credential.isToken(token) || saved }
    var canTest: Bool { !testing && !claiming && showsTest }

    /// The token as pasted, without the spaces and line ends around or inside it.
    private var cleanToken: String { token.filter { !$0.isWhitespace } }

    /// Changes the page has not sent to the server saved now.
    var unsent: Int { store.unsent }

    func save(moveAccepted: Bool = false) {
        if claiming { return }
        guard let address = ServerUrl.normalize(url) else {
            urlInvalid = true
            return
        }
        // Removing the server is its own button, which asks first.
        // A token saved before stays good whatever it looks like.
        let kept = !cleanToken.isEmpty && cleanToken == store.config?.token
        let credential = kept ? .token(cleanToken) : Credential.read(token)
        // Before anything happens: a code must not be spent for a change not made.
        if credential != nil, !moveAccepted, asksBeforeMoving(from: store.config?.url, to: address, unsent: unsent) {
            askMove = true
            return
        }
        switch credential {
        case nil: tokenMissing = true
        case let .token(token): keep(address, token)
        case let .code(code): claim(address, code)
        }
    }

    private func keep(_ address: String, _ newToken: String) {
        url = address
        token = newToken
        do {
            try store.save(url: address, token: newToken)
        } catch {
            return
        }
        saved = true
        onChanged()
    }

    private func claim(_ address: String, _ code: String) {
        url = address
        claiming = true
        claimFailure = nil
        Task {
            let result = await ApiClient().claimPairing(server: address, code: code, label: "iPhone")
            claiming = false
            if case let .connected(token) = result {
                keep(address, token)
            } else {
                claimFailure = result
            }
        }
    }

    func remove() {
        store.clear()
        url = ""
        token = ""
        saved = false
        status = nil
        onChanged()
    }

    func test() {
        guard let address = ServerUrl.normalize(url) else {
            urlInvalid = true
            return
        }
        url = address
        testing = true
        status = nil
        let config = ServerConfig(url: address, token: cleanToken)
        Task {
            let result = await ApiClient().testConnection(config)
            testing = false
            status = result.status
            httpCode = result.code
        }
    }

    private func edited() {
        status = nil
        claimFailure = nil
        saved = false
    }
}
