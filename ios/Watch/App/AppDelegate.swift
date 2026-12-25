// SPDX-License-Identifier: AGPL-3.0-or-later
import HealthKit
import WatchConnectivity
import WatchKit

/// What the system tells the app outside its screens.
@MainActor
final class AppDelegate: NSObject, WKApplicationDelegate {
    private var connectivityTasks: [WKWatchConnectivityRefreshBackgroundTask] = []

    /// Demo screens ask for nothing and talk to nobody.
    private var model: WatchModel? {
        #if DEBUG
        if Demo.requested != nil { return nil }
        #endif
        return WatchModel.shared
    }

    func applicationDidFinishLaunching() {
        model?.phone.onContentDelivered = { [weak self] in self?.completeConnectivityTasks() }
    }

    /// The phone started a workout and opened the app for it.
    func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
        model?.openedByPhone()
    }

    /// The app was killed while a workout session ran.
    func handleActiveWorkoutRecovery() {
        model?.recoverSession()
    }

    func handle(_ backgroundTasks: Set<WKRefreshBackgroundTask>) {
        for task in backgroundTasks {
            if let connectivity = task as? WKWatchConnectivityRefreshBackgroundTask, model != nil {
                connectivityTasks.append(connectivity)
            } else {
                task.setTaskCompletedWithSnapshot(false)
            }
        }
        completeConnectivityTasks()
    }

    /// Kept until WatchConnectivity has handed over what woke the app.
    private func completeConnectivityTasks() {
        guard !WCSession.default.hasContentPending else { return }
        connectivityTasks.forEach { $0.setTaskCompletedWithSnapshot(false) }
        connectivityTasks = []
    }
}
