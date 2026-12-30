// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// A set of a cardio exercise: the heart rate large, how far the goal is, and "Start" or "Stop". Between two sets the
/// time left of the rest takes the large place.
struct CardioSetView: View {
    let state: WorkoutScreenState
    let set: SetToDo
    let cardio: CardioState
    let metrics: Metrics
    let actions: WorkoutActions

    /// The set for which "Stop the recording?" is open.
    @State private var asking: String?

    var body: some View {
        let open = cardio.running && asking == set.setId
        ZStack(alignment: .topLeading) {
            content
            HeartLine(state: state, metrics: metrics, coversLarge: open)
        }
    }

    @ViewBuilder
    private var content: some View {
        if cardio.running && asking == set.setId {
            StopQuestion(
                metrics: metrics,
                onStop: {
                    asking = nil
                    actions.confirm(set.load, set.reps, set.setId)
                },
                onGoOn: { asking = nil })
        } else {
            VStack(spacing: 2) {
                VStack(spacing: 0) {
                    Color.clear.frame(height: metrics.topBand)
                    SetHeader(set: set, metrics: metrics, hint: state.hint)
                }
                VStack(spacing: 0) {
                    large
                    if let under { under.font(Metrics.text(metrics.status)).lineLimit(1).minimumScaleFactor(0.7) }
                }
                .padding(.horizontal, metrics.side)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                button
            }
            // A question left open by a set that stopped elsewhere does not come back with the next start.
            .onChange(of: cardio.running) { _, _ in asking = nil }
        }
    }

    @ViewBuilder
    private var large: some View {
        if let rest = set.rest, rest.leftS > 0 {
            number(rest.text)
        } else if let bpm = state.largeBpm {
            HeartNumber(bpm: bpm, size: metrics.cardioDigits)
        } else {
            number(cardio.running ? cardio.elapsedS.map(Strings.clock) ?? Strings.noValue : Strings.clock(0))
        }
    }

    private func number(_ text: String) -> some View {
        Text(text).font(Metrics.title(metrics.cardioDigits)).lineLimit(1).minimumScaleFactor(0.5)
    }

    /// How far along the set is, or what its goal is; nil when the large number has said it all.
    private var under: Text? {
        if let rest = set.rest, rest.leftS > 0 { return nil }
        guard cardio.running else { return cardio.goalText.map { Text(Strings.format("workout_goal", $0)) } }
        // Without a heart rate the time is the large number.
        let time = state.largeBpm == nil ? nil : cardio.elapsedS.map(Strings.clock)
        if let distance = cardio.distanceText, cardio.goalS == nil {
            return time.map { distance + Text(verbatim: " · \($0)").foregroundStyle(Palette.muted) } ?? distance
        }
        guard let goal = cardio.goalText else { return time.map { Text($0) } }
        return time.map { outOf($0, goal) } ?? Text(Strings.format("workout_of_goal", goal)).foregroundStyle(Palette.muted)
    }

    @ViewBuilder
    private var button: some View {
        if cardio.running {
            BottomButton(face: .word(Strings.text("workout_stop")), metrics: metrics) {
                if !cardio.locked { asking = set.setId }
            }
        } else if state.undo != .none {
            ConfirmButton(undo: state.undo, metrics: metrics, onConfirm: {}, onUndo: actions.undo)
        } else {
            BottomButton(face: .word(Strings.text("workout_start")), metrics: metrics) { actions.start(set.setId) }
        }
    }
}

/// A heart and the number of beats, read as one.
struct HeartNumber: View {
    let bpm: Int
    let size: CGFloat

    var body: some View {
        HStack(spacing: size * 0.1) {
            Image(systemName: "heart.fill")
                .font(.system(size: size * 0.4))
                .foregroundStyle(Palette.muted)
            Text(verbatim: String(bpm)).font(Metrics.title(size)).lineLimit(1).minimumScaleFactor(0.5)
        }
        .accessibilityElement()
        .accessibilityLabel(Strings.format("workout_bpm_description", bpm))
    }
}

/// "12:40 / 30:00", the goal in grey.
private func outOf(_ done: String, _ goal: String) -> Text {
    Text(verbatim: done) + Text(verbatim: " / \(goal)").foregroundStyle(Palette.muted)
}

extension CardioState {
    /// The goal as shown: "30:00" or "3 km"; nil without one.
    var goalText: String? {
        if let goalS { return Strings.clock(Int64(goalS)) }
        return goalM.map { "\(unit($0, decimals: 2, .toNearestOrAwayFromZero)) \(distanceLabel)" }
    }

    /// "1,9 / 3 km", or "1,9 km" without a distance goal; nil while no distance is known.
    var distanceText: Text? {
        guard let distanceM else { return nil }
        // Rounded down, so that the goal is not shown before it is reached.
        let covered = unit(distanceM, decimals: 1, .down)
        guard goalM != nil, let goalText else { return Text(verbatim: "\(covered) \(distanceLabel)") }
        return outOf(covered, goalText)
    }

    /// "12 / 30 min", the distance, or the goal before the start: the screen with the wrist down changes once a minute.
    var dimmedText: String? {
        guard running else { return goalText.map { Strings.format("workout_goal", $0) } }
        let minutes = elapsedS.map { String($0 / 60) }
        if let goalS { return minutes.map { Strings.format("workout_minutes", "\($0) / \(goalS / 60)") } }
        if let distanceM {
            let covered = unit(distanceM, decimals: 1, .down)
            return goalM == nil ? "\(covered) \(distanceLabel)" : "\(covered) / \(goalText ?? "")"
        }
        return minutes.map { Strings.format("workout_minutes", $0) }
    }

    private func unit(_ metres: Double, decimals: Int, _ rule: FloatingPointRoundingRule) -> String {
        (metres / distanceUnitM)
            .formatted(.number.grouping(.never).precision(.fractionLength(0...decimals)).rounded(rule: rule))
    }
}
