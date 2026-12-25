// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI

enum Route: Hashable {
    case settings, server, health, treadmill, check
}

/// The pages over the root, which is the web app or, without a server, the server settings.
@MainActor
final class AppRouter: ObservableObject {
    @Published var path: [Route] = []

    func show(_ route: Route) {
        if path.last != route { path.append(route) }
    }

    func showTreadmill() {
        if path.last != .treadmill { path = [.treadmill] }
    }

    func toRoot() {
        if !path.isEmpty { path = [] }
    }
}
