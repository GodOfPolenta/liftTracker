// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import UIKit
import UserNotifications

enum NotificationCategory {
    static let rest = "rest"
    static let belt = "belt"
}

/// The end of a rest as a scheduled notification with sound, and its countdown (docs/ios.md). Without the permission nothing
/// is shown and nothing fails.
final class RestNotifications: RestSink {
    private static let identifierKey = "rest_notification"

    private let activity: RestActivity
    private var center: UNUserNotificationCenter { .current() }
    /// The watch tells the end of the rest: the phone's notification makes no sound and does not alert.
    private let watchSignals: () -> Bool
    /// Rings in front, where a silent notification would leave the phone mute.
    private var ring: DispatchWorkItem?
    private static let lateLimitS: TimeInterval = 5

    init(activity: RestActivity, watchSignals: @escaping () -> Bool) {
        self.activity = activity
        self.watchSignals = watchSignals
    }

    func show(_ rest: Rest) {
        let activity = activity
        // The page calls on the main thread.
        MainActor.assumeIsolated { activity.show(rest) }
        let content = UNMutableNotificationContent()
        content.title = L("rest_over_title")
        content.body = [rest.title, rest.text]
            .filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
            .joined(separator: " · ")
        let quiet = watchSignals()
        if quiet {
            content.interruptionLevel = .passive
            ringInFront(atEpochS: Double(rest.endEpochMs) / 1000)
        } else {
            content.sound = .default
        }
        content.categoryIdentifier = NotificationCategory.rest
        let delay = max(1, Double(rest.endEpochMs) / 1000 - Date().timeIntervalSince1970)
        // A new identifier each time: a removal still on its way cannot take the new one with it.
        let identifier = "rest-\(UUID().uuidString)"
        UserDefaults.standard.set(identifier, forKey: Self.identifierKey)
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: delay, repeats: false)
        center.add(UNNotificationRequest(identifier: identifier, content: content, trigger: trigger))
    }

    private func ringInFront(atEpochS end: TimeInterval) {
        ring?.cancel()
        let work = DispatchWorkItem {
            MainActor.assumeIsolated {
                // Not for an end long past, after the app was suspended.
                guard UIApplication.shared.applicationState == .active,
                      Date().timeIntervalSince1970 - end < Self.lateLimitS else { return }
                InAppSignal.ring()
            }
        }
        ring = work
        let left = max(0, end - Date().timeIntervalSince1970)
        DispatchQueue.main.asyncAfter(wallDeadline: .now() + left, execute: work)
    }

    func cancel() {
        let activity = activity
        MainActor.assumeIsolated { activity.end() }
        ring?.cancel()
        ring = nil
        guard let identifier = UserDefaults.standard.string(forKey: Self.identifierKey) else { return }
        center.removePendingNotificationRequests(withIdentifiers: [identifier])
        center.removeDeliveredNotifications(withIdentifiers: [identifier])
    }
}
