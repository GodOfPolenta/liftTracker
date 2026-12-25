// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The server screen: address, token, test, save and remove.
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
    /// Save was tapped without a token.
    @Published private(set) var tokenMissing = false
    @Published private(set) var testing = false
    @Published private(set) var status: ConnectionStatus?
    /// HTTP status of an `other` result.
    @Published private(set) var httpCode: Int?
    @Published private(set) var saved = false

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
        status == .unreachable && ServerUrl.hostOf(url).map(ServerUrl.isPrivateHost) == true
    }

    /// The token as pasted, without the spaces and line ends around or inside it.
    private var cleanToken: String { token.filter { !$0.isWhitespace } }

    func save() {
        guard let address = ServerUrl.normalize(url) else {
            urlInvalid = true
            return
        }
        // Removing the server is its own button, which asks first.
        guard !cleanToken.isEmpty else {
            tokenMissing = true
            return
        }
        url = address
        token = cleanToken
        do {
            try store.save(url: address, token: cleanToken)
        } catch {
            return
        }
        saved = true
        onChanged()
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
        saved = false
    }
}
