// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import LiftTrackerCore
import UserNotifications

/// Local notifications for the end of a rest or of a goal, while no workout session keeps the app running.
@MainActor
final class RestAlerts: NSObject, WatchAlerting {
    private let log: EventLogging
    private let center = UNUserNotificationCenter.current()
    private var wanted: [WatchAlert: Int64] = [:]

    init(log: EventLogging) {
        self.log = log
        super.init()
        center.delegate = self
    }

    func schedule(_ alert: WatchAlert, atMs: Int64) {
        wanted[alert] = atMs
        add(alert, atMs: atMs)
    }

    func cancel(_ alert: WatchAlert) {
        wanted[alert] = nil
        center.removePendingNotificationRequests(withIdentifiers: [identifier(alert)])
        center.removeDeliveredNotifications(withIdentifiers: [identifier(alert)])
    }

    /// Asked only once it is needed; what was planned before the answer is added again.
    func requestAuthorization() {
        Task {
            do {
                guard try await center.requestAuthorization(options: [.alert, .sound]) else { return }
                wanted.forEach { add($0.key, atMs: $0.value) }
            } catch {
                log.error(where: "notifications", message: error.localizedDescription)
            }
        }
    }

    private func add(_ alert: WatchAlert, atMs: Int64) {
        let left = Double(atMs) / 1000 - Date().timeIntervalSince1970
        guard left > 0 else { return }
        let content = UNMutableNotificationContent()
        content.title = Strings.text(alert == .restOver ? "alert_rest_over" : "alert_goal_reached")
        content.sound = .default
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1, left), repeats: false)
        let request = UNNotificationRequest(identifier: identifier(alert), content: content, trigger: trigger)
        // Fails without permission, which is fine.
        center.add(request, withCompletionHandler: nil)
    }

    private func identifier(_ alert: WatchAlert) -> String {
        alert == .restOver ? "rest-over" : "goal-reached"
    }
}

extension RestAlerts: UNUserNotificationCenterDelegate {
    /// With the app in front the haptic of the app already told it.
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        []
    }
}
