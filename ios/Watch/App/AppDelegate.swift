// SPDX-License-Identifier: AGPL-3.0-or-later
import HealthKit
import WatchConnectivity
import WatchKit

/// What the system tells the app outside its screens.
@MainActor
final class AppDelegate: NSObject, WKApplicationDelegate {
    private var connectivityTasks: [WKWatchConnectivityRefreshBackgroundTask] = []
    private var waiting: Task<Void, Never>?
    /// The longest a task is kept when the system never gets to "nothing pending".
    private static let waitLimitS = 10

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
        guard !connectivityTasks.isEmpty else { return }
        if delivered {
            finishTasks()
        } else if waiting == nil {
            // "Nothing pending" may come without another call: looked at again, up to the limit.
            waiting = Task {
                for _ in 0..<(Self.waitLimitS * 2) where !delivered {
                    try? await Task.sleep(nanoseconds: 500_000_000)
                    if Task.isCancelled { return }
                }
                waiting = nil
                finishTasks()
            }
        }
    }

    private var delivered: Bool {
        WCSession.default.activationState == .activated && !WCSession.default.hasContentPending
    }

    private func finishTasks() {
        waiting?.cancel()
        waiting = nil
        // The app is suspended after this: what waits for the 2 s gap goes now.
        model?.controller.flushNow()
        connectivityTasks.forEach { $0.setTaskCompletedWithSnapshot(false) }
        connectivityTasks = []
    }
}
