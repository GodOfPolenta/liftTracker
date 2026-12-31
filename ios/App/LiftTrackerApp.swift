// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

@main
struct LiftTrackerApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            content
                .tint(Palette.text)
                .foregroundStyle(Palette.text)
                .font(AppFont.text(16))
                .onOpenURL { url in
                    if url == RestAttributes.openURL { delegate.container.router.toRoot() }
                    if let path = linkPath(url.absoluteString) {
                        delegate.container.router.toRoot()
                        delegate.container.web.openLink(path)
                    }
                    delegate.container.pairing.open(url.absoluteString)
                }
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .active: delegate.container.becameActive()
            case .inactive: delegate.container.becameInactive()
            case .background: delegate.container.enteredBackground()
            default: break
            }
        }
    }

    @ViewBuilder private var content: some View {
        #if DEBUG
        if let name = Demo.screenName {
            DemoRoot(name: name)
        } else {
            RootView(container: delegate.container, router: delegate.container.router)
        }
        #else
        RootView(container: delegate.container, router: delegate.container.router)
        #endif
    }
}
