// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import UserNotifications

enum NotificationCategory {
    static let rest = "rest"
    static let belt = "belt"
}

/// The end of a rest as a scheduled notification with sound (docs/ios.md). Without the permission nothing
/// is shown and nothing fails.
final class RestNotifications: RestSink {
    private static let identifierKey = "rest_notification"

    private var center: UNUserNotificationCenter { .current() }

    func show(_ rest: Rest) {
        let content = UNMutableNotificationContent()
        content.title = L("rest_over_title")
        content.body = [rest.title, rest.text]
            .filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
            .joined(separator: " · ")
        content.sound = .default
        content.categoryIdentifier = NotificationCategory.rest
        let delay = max(1, Double(rest.endEpochMs) / 1000 - Date().timeIntervalSince1970)
        // A new identifier each time: a removal still on its way cannot take the new one with it.
        let identifier = "rest-\(UUID().uuidString)"
        UserDefaults.standard.set(identifier, forKey: Self.identifierKey)
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: delay, repeats: false)
        center.add(UNNotificationRequest(identifier: identifier, content: content, trigger: trigger))
    }

    func cancel() {
        guard let identifier = UserDefaults.standard.string(forKey: Self.identifierKey) else { return }
        center.removePendingNotificationRequests(withIdentifiers: [identifier])
        center.removeDeliveredNotifications(withIdentifiers: [identifier])
    }
}
