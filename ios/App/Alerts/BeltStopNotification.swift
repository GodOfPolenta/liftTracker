// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import UserNotifications

/// The warning that the belt may still be moving: a notification with sound, 3 times at 10 s.
@MainActor
final class BeltStopNotification: BeltWarningSink {
    private static let identifiers = ["belt-1", "belt-2", "belt-3"]
    private static let apartS: TimeInterval = 10

    func warn() {
        let content = UNMutableNotificationContent()
        content.title = L("treadmill_belt_warning_title")
        content.body = L("treadmill_belt_warning_text")
        content.sound = .default
        content.categoryIdentifier = NotificationCategory.belt
        for (index, identifier) in Self.identifiers.enumerated() {
            let trigger = index == 0
                ? nil
                : UNTimeIntervalNotificationTrigger(timeInterval: Double(index) * Self.apartS, repeats: false)
            UNUserNotificationCenter.current().add(
                UNNotificationRequest(identifier: identifier, content: content, trigger: trigger))
        }
    }

    func clear() {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: Self.identifiers)
        center.removeDeliveredNotifications(withIdentifiers: Self.identifiers)
    }
}
