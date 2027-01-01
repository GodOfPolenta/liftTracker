// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The set, its target and the countdown on one line; the group; the exercise.
struct SetHeader: View {
    let set: SetToDo
    let metrics: Metrics
    /// In place of the lines: neither wheels nor button move.
    let hint: WorkoutHint
    /// The time left stands large below.
    var resting = false
    /// A name too long runs; else it ends in "…".
    var moves = true

    var body: some View {
        lines
            .opacity(coversAll ? 0 : 1)
            .accessibilityHidden(coversAll)
            .overlay {
                if coversAll {
                    hintText(hint == .finish ? "finish_hint" : "list_hint", size: metrics.status)
                }
            }
            .offersExercises()
    }

    /// With a group there is room for two lines under the first one, which stays.
    private var coversAll: Bool {
        hint == .finish || (hint == .list && (groupLine == nil || set.cardio != nil))
    }

    /// With the line of the next exercise below there is no room for one more: the place goes before the set, "A1 · 2/3".
    private var groupLine: String? { self.set.next == nil || set.place == nil ? set.group : nil }
    private var place: String? { self.set.next == nil ? nil : set.place }

    private func hintText(_ key: String, size: CGFloat) -> some View {
        Text(Strings.text(key))
            .font(Metrics.title(size))
            .multilineTextAlignment(.center)
            .lineLimit(2)
            .minimumScaleFactor(0.7)
            .padding(.horizontal, metrics.side)
    }

    private var lines: some View {
        VStack(spacing: 0) {
            if let line = status {
                line
                    .font(Metrics.text(metrics.status))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    // Smaller only for want of width: the stack would squeeze it for want of height too.
                    .fixedSize(horizontal: false, vertical: true)
            }
            VStack(spacing: 0) {
                if let group = groupLine, set.cardio == nil || status == nil {
                    Text(group)
                        .font(Metrics.text(metrics.group))
                        .foregroundStyle(Palette.muted)
                        .lineLimit(1)
                }
                name
            }
            .opacity(hint == .list ? 0 : 1)
            .overlay { if hint == .list && !coversAll { hintText("list_hint", size: metrics.status - 1) } }
        }
        .padding(.horizontal, metrics.side)
        .accessibilityElement(children: .combine)
    }

    /// Cardio goes on for long: a name just too wide is made smaller rather than moved back and forth all the time.
    @ViewBuilder
    private var name: some View {
        if !moves {
            Text(set.exercise).font(Metrics.title(metrics.name)).lineLimit(1)
        } else if set.cardio == nil {
            Marquee(text: set.exercise, font: Metrics.title(metrics.name))
        } else {
            ViewThatFits(in: .horizontal) {
                Text(set.exercise).font(Metrics.title(metrics.name)).lineLimit(1)
                Text(set.exercise).font(Metrics.title(metrics.name - 2)).lineLimit(1)
                Text(set.exercise).font(Metrics.title(metrics.name - 3)).lineLimit(1)
                Marquee(text: set.exercise, font: Metrics.title(metrics.name))
            }
        }
    }

    private var status: Text? {
        if let cardio = set.cardio { return cardioLine(cardio) }
        return statusLine
    }

    /// The goal reached, or the set and the rest; nil without anything to say.
    private func cardioLine(_ cardio: CardioState) -> Text? {
        if cardio.reached { return Text(Strings.text("workout_goal_reached")).foregroundStyle(Palette.ok) }
        var parts: [Text] = []
        // An only set needs no number.
        if set.label != "1/1" && !set.label.isEmpty {
            parts.append(Text(set.label).foregroundStyle(set.warmup ? Palette.warm : Palette.text))
        }
        if let rest = set.rest {
            parts.append(Text(Strings.text(rest.leftS > 0 ? "workout_rest" : "workout_rest_over"))
                .foregroundStyle(rest.leftS > 0 ? Palette.text : Palette.accentText))
        }
        guard let first = parts.first else { return nil }
        return parts.dropFirst().reduce(first) { $0 + Text(verbatim: " · ") + $1 }
    }

    private var statusLine: Text {
        var line = Text(set.label).foregroundStyle(set.warmup ? Palette.warm : Palette.text)
        if let place { line = Text(verbatim: "\(place) · ").foregroundStyle(Palette.muted) + line }
        if let target = set.targetText(showsGoal: set.timer != nil) {
            line = line + Text(verbatim: " · \(target)")
        }
        if let rest = set.rest, !resting {
            let countdown = Text(rest.text)
                .font(Metrics.title(metrics.status + 1))
                .foregroundStyle(rest.leftS == 0 ? Palette.accentText : Palette.text)
            line = line + Text(verbatim: " · ") + countdown
        }
        return line
    }
}

extension SetToDo {
    /// "A1" in a superset or circuit.
    var place: String? {
        let place = group.map(WatchList.place)
        return place?.first?.isLetter == true ? place : nil
    }

    /// The target of a set. That of a timed one is its goal, not said again while the goal stands large below.
    func targetText(showsGoal: Bool) -> String? {
        let text = timed ? (showsGoal ? goalS.map { Strings.clock(Int64($0)) } : nil) : target
        return text?.isEmpty == false ? text : nil
    }
}

extension RestCountdown {
    /// The time left, or "Go".
    var text: String {
        leftS == 0 ? Strings.text("workout_rest_over") : Strings.clock(leftS)
    }
}
