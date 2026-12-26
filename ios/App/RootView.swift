// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI

struct RootView: View {
    @ObservedObject var container: AppContainer
    @ObservedObject var router: AppRouter

    var body: some View {
        NavigationStack(path: $router.path) {
            root
                .toolbar(.hidden, for: .navigationBar)
                .navigationDestination(for: Route.self) { route in
                    destination(route)
                        .toolbar(.hidden, for: .navigationBar)
                        .background(SwipeBack())
                }
        }
    }

    @ViewBuilder private var root: some View {
        if container.serverURL == nil {
            ServerScreen(container: container, firstRun: true)
        } else {
            WebScreen(host: container.web, router: router)
        }
    }

    @ViewBuilder private func destination(_ route: Route) -> some View {
        switch route {
        case .settings: SettingsScreen(container: container)
        case .server: ServerScreen(container: container, firstRun: false)
        case .health: HealthScreen(model: container.health)
        case .treadmill:
            TreadmillScreen(model: container.treadmillModel, central: container.central)
        case .check: CheckScreen(container: container)
        }
    }
}
