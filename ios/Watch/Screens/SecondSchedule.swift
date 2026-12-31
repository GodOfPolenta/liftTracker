// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// One entry now, then one each time the rest countdown or a running time shows another second; that of cardio another
/// minute with the wrist down.
struct SecondSchedule: TimelineSchedule {
    let restEndMs: Int64?
    let startedMs: Int64?
    let cardioStartedMs: Int64?

    /// A little after the change, so that the clock has passed it when the screen is drawn.
    private static let slackMs: Int64 = 20

    func entries(from startDate: Date, mode: TimelineScheduleMode) -> AnyIterator<Date> {
        let restEndMs = restEndMs
        let startedMs = startedMs
        let cardioStartedMs = cardioStartedMs
        var nowMs = Int64(startDate.timeIntervalSince1970 * 1000)
        var first = true
        return AnyIterator {
            if first {
                first = false
                return startDate
            }
            let waits = [
                nextRestChangeMs(restEndMs: restEndMs, nowMs: nowMs),
                nextTimerChangeMs(startedMs: startedMs, nowMs: nowMs),
                nextCardioChangeMs(startedMs: cardioStartedMs, nowMs: nowMs, perMinute: mode == .lowFrequency),
            ]
            guard let wait = waits.compactMap({ $0 }).min() else { return nil }
            nowMs += wait
            return Date(timeIntervalSince1970: Double(nowMs + SecondSchedule.slackMs) / 1000)
        }
    }
}
