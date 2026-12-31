// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI

enum Route: Hashable {
    /// `connect` is the server screen opened from the first screen or from the page inside the app.
    /// `watch` and `phone` are parts of the settings, opened from the page.
    case settings, watch, phone, server, connect, health, treadmill, check
}

/// The pages over the root, which is the web app or, with nothing chosen yet, the first screen.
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
