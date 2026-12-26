// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI
import WatchKit

@main
struct LiftTrackerWatchApp: App {
    @WKApplicationDelegateAdaptor(AppDelegate.self) private var delegate

    var body: some Scene {
        WindowGroup {
            #if DEBUG
            if let demo = Demo.requested {
                DemoView(name: demo)
            } else {
                RootView(model: WatchModel.shared)
            }
            #else
            RootView(model: WatchModel.shared)
            #endif
        }
    }
}
