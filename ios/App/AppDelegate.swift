// SPDX-License-Identifier: AGPL-3.0-or-later
import UIKit
import UserNotifications

/// Makes the container at launch, also when the system starts the app in the background for the watch or
/// the treadmill, and routes taps on notifications.
@MainActor
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    lazy var container = AppContainer()

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        #if DEBUG
        if Demo.screenName != nil { return true }
        Demo.configureWeb(container)
        #endif
        container.start()
        return true
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound, .list])
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let category = response.notification.request.content.categoryIdentifier
        DispatchQueue.main.async {
            MainActor.assumeIsolated { self.opened(category) }
        }
        completionHandler()
    }

    private func opened(_ category: String) {
        if category == NotificationCategory.belt {
            container.router.showTreadmill()
        } else {
            container.router.toRoot()
        }
    }
}
