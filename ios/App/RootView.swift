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
        .modifier(PhoneQuestionAlert(host: container.web))
        .modifier(PairingSheet(model: container.pairing))
    }

    @ViewBuilder private var root: some View {
        if container.pageURL != nil {
            WebScreen(host: container.web, router: router)
        } else if container.settings.hasPage {
            WelcomeScreen(
                usePhone: { container.choosePhoneOnly() },
                connect: { router.show(.connect) },
                settings: { router.show(.settings) })
        } else {
            ServerScreen(container: container, place: .root)
        }
    }

    @ViewBuilder private func destination(_ route: Route) -> some View {
        switch route {
        case .settings: SettingsScreen(container: container)
        case .watch: SettingsScreen(container: container, part: .watch)
        case .phone: SettingsScreen(container: container, part: .app)
        case .server: ServerScreen(container: container, place: .settings)
        case .connect: ServerScreen(container: container, place: .welcome)
        case .health: HealthScreen(model: container.health)
        case .treadmill:
            TreadmillScreen(model: container.treadmillModel, central: container.central)
        case .check: CheckScreen(container: container)
        }
    }
}
