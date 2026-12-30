// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The set, its target and the countdown on one line; the group; the exercise.
struct SetHeader: View {
    let set: SetToDo
    let metrics: Metrics
    /// How to finish, in place of all the lines: neither wheels nor button move.
    let hint: Bool

    var body: some View {
        lines
            .opacity(hint ? 0 : 1)
            .accessibilityHidden(hint)
            .overlay {
                if hint {
                    Text(Strings.text("finish_hint"))
                        .font(Metrics.title(metrics.status))
                        .multilineTextAlignment(.center)
                        .lineLimit(2)
                        .minimumScaleFactor(0.8)
                        .padding(.horizontal, metrics.side)
                }
            }
    }

    private var lines: some View {
        VStack(spacing: 0) {
            statusLine
                .font(Metrics.text(metrics.status))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                // Smaller only for want of width: the stack would squeeze it for want of height too.
                .fixedSize(horizontal: false, vertical: true)
            if let group = set.group {
                Text(group)
                    .font(Metrics.text(metrics.group))
                    .foregroundStyle(Palette.muted)
                    .lineLimit(1)
            }
            Marquee(text: set.exercise, font: Metrics.title(metrics.name))
        }
        .padding(.horizontal, metrics.side)
        .accessibilityElement(children: .combine)
    }

    private var statusLine: Text {
        var line = Text(set.label).foregroundStyle(set.warmup ? Palette.warm : Palette.text)
        if let target = set.targetText(showsGoal: set.timer != nil) {
            line = line + Text(verbatim: " · \(target)")
        }
        if let rest = set.rest {
            let countdown = Text(rest.text)
                .font(Metrics.title(metrics.status + 1))
                .foregroundStyle(rest.leftS == 0 ? Palette.accentText : Palette.text)
            line = line + Text(verbatim: " · ") + countdown
        }
        return line
    }
}

extension SetToDo {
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
