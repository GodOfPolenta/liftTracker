// SPDX-License-Identifier: AGPL-3.0-or-later
#if DEBUG
import Foundation
import LiftTrackerCore

/// The launch arguments of ios/scripts/screenshots.sh.
enum Demo {
    private static func argument(_ name: String) -> String? {
        let all = ProcessInfo.processInfo.arguments
        guard let index = all.firstIndex(of: "-\(name)"), index + 1 < all.count else { return nil }
        return all[index + 1]
    }

    static var isActive: Bool { argument("demo") != nil }

    /// The fake screen to show; nil for `web` and `phone-local`, which are the real app.
    static var screenName: String? {
        let name = argument("demo")
        return name == "web" || name == "phone-local" ? nil : name
    }

    /// The page inside the app, used and checked by `DemoPhonePage`.
    static var checksPhonePage: Bool { argument("demo") == "phone-local" }

    /// `-demo web -server URL -token T` configures the real web view, `-demo phone-local` the page inside the app.
    @MainActor
    static func configureWeb(_ container: AppContainer) {
        if checksPhonePage {
            container.settings.clear()
            container.choosePhoneOnly()
            return
        }
        guard argument("demo") == "web", let server = argument("server"),
              let url = ServerUrl.normalize(server), let token = argument("token")
        else { return }
        try? container.settings.save(url: url, token: token)
        container.serverChanged()
    }
}
#endif
