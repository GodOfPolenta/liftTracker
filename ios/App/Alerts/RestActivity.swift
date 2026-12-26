// SPDX-License-Identifier: AGPL-3.0-or-later
import ActivityKit
import LiftTrackerCore
import UIKit

/// The countdown of a rest as a Live Activity (docs/ios.md). Turned off in the system's settings, nothing is
/// shown and nothing fails.
@MainActor
final class RestActivity {
    private var current: Activity<RestAttributes>?
    /// A `restStart` cancels the rest before it: ending waits a moment, so that the new one can take its place.
    /// In the background iOS lets an app change an activity but not start one.
    private var ending: DispatchWorkItem?
    /// The changes reach the system in the order they were made.
    private var last: Task<Void, Never>?

    init() {
        // What an app closed during a rest left behind.
        current = Activity<RestAttributes>.activities.first(where: Self.isShown)
    }

    func show(_ rest: Rest) {
        ending?.cancel()
        ending = nil
        let state = RestAttributes.ContentState(
            start: Self.date(rest.startEpochMs), end: Self.date(rest.endEpochMs),
            title: rest.title, text: rest.text, over: L("rest_over_title"))
        // Stale from its end on: the system then draws it as over, also with the app suspended.
        let content = ActivityContent(state: state, staleDate: state.end)
        if let activity = current, Self.isShown(activity) {
            inOrder { await activity.update(content) }
        } else {
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
            // Refused in the background: the notification at the end still comes.
            current = try? Activity.request(attributes: RestAttributes(), content: content)
        }
    }

    func end() {
        ending?.cancel()
        let work = DispatchWorkItem { [weak self] in
            MainActor.assumeIsolated { self?.endNow() }
        }
        ending = work
        DispatchQueue.main.async(execute: work)
    }

    /// The app is in front again: the page tells the rest that is over.
    func endIfOver() {
        if let current, current.content.state.end <= Date() { endNow() }
    }

    private func endNow() {
        ending = nil
        current = nil
        let activities = Activity<RestAttributes>.activities
        guard !activities.isEmpty else { return }
        inOrder {
            for activity in activities { await activity.end(nil, dismissalPolicy: .immediate) }
        }
    }

    private func inOrder(_ change: @escaping @MainActor () async -> Void) {
        let before = last
        let hold = BackgroundTask("rest activity")
        last = Task { @MainActor in
            await before?.value
            await change()
            hold.end()
        }
    }

    private static func isShown(_ activity: Activity<RestAttributes>) -> Bool {
        activity.activityState == .active || activity.activityState == .stale
    }

    private static func date(_ epochMs: Int64) -> Date { Date(timeIntervalSince1970: Double(epochMs) / 1000) }
}
