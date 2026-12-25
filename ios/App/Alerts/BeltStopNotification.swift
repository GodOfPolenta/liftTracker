// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import UIKit
import UserNotifications

/// The warning that the belt may still be moving: a notification with sound, 3 times at 10 s.
@MainActor
final class BeltStopNotification: BeltWarningSink {
    private static let identifiers = ["belt-1", "belt-2", "belt-3"]
    private static let apartS: TimeInterval = 10

    /// Shows the treadmill screen.
    var onFailed: (@MainActor () -> Void)?
    /// The stop failed while the app was not in front, and the screen was not shown yet.
    private var unseen = false
    private var ringing: Task<Void, Never>?

    func warn() {
        schedule(afterS: 0)
        if UIApplication.shared.applicationState == .active {
            onFailed?()
            ringWithoutNotification()
        } else {
            unseen = true
        }
    }

    func expect(inMs ms: Int64) {
        schedule(afterS: Double(ms) / 1000)
    }

    func clear() {
        unseen = false
        ringing?.cancel()
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: Self.identifiers)
        center.removeDeliveredNotifications(withIdentifiers: Self.identifiers)
    }

    func becameActive() {
        if unseen { onFailed?() }
        unseen = false
    }

    /// Replaces what was scheduled before: the identifiers are the same.
    private func schedule(afterS: TimeInterval) {
        let content = UNMutableNotificationContent()
        content.title = L("treadmill_belt_warning_title")
        content.body = L("treadmill_belt_warning_text")
        content.sound = .default
        content.categoryIdentifier = NotificationCategory.belt
        for (index, identifier) in Self.identifiers.enumerated() {
            let delay = afterS + Double(index) * Self.apartS
            let trigger = delay > 0 ? UNTimeIntervalNotificationTrigger(timeInterval: delay, repeats: false) : nil
            UNUserNotificationCenter.current().add(
                UNNotificationRequest(identifier: identifier, content: content, trigger: trigger))
        }
    }

    /// As often and as far apart as the notifications, when they cannot make a sound.
    private func ringWithoutNotification() {
        ringing?.cancel()
        ringing = Task {
            let settings = await UNUserNotificationCenter.current().notificationSettings()
            if settings.authorizationStatus == .authorized && settings.soundSetting == .enabled { return }
            for _ in Self.identifiers {
                if Task.isCancelled || UIApplication.shared.applicationState != .active { return }
                InAppSignal.ring()
                try? await Task.sleep(nanoseconds: UInt64(Self.apartS * 1_000_000_000))
            }
        }
    }
}
