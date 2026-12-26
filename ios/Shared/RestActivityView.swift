// SPDX-License-Identifier: AGPL-3.0-or-later
#if os(iOS)
import ActivityKit
import SwiftUI

/// What the Live Activity of a rest shows. The app makes it, the extension `Widgets` draws it.
struct RestAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var start: Date
        var end: Date
        /// The next exercise and the next set, in the language of the page.
        var title: String
        var text: String
        /// The words for a rest that is over: the extension has no strings of its own.
        var over: String

        var interval: ClosedRange<Date> { min(start, end)...end }
    }

    /// A tap opens the app on the workout.
    static let openURL = URL(string: "lifttracker://workout")!
}

/// Next exercise and set, the time left, and the edge of the watch laid flat (docs/design.md).
/// The system moves time and bar by itself.
struct RestActivityView: View {
    let state: RestAttributes.ContentState
    let isOver: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(state.title)
                        .font(AppFont.strong(16))
                        .foregroundStyle(Palette.text)
                        .lineLimit(2)
                    if !state.text.isEmpty {
                        Text(state.text)
                            .font(AppFont.text(15))
                            .foregroundStyle(Palette.muted)
                            .lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                RestTime(state: state, isOver: isOver, size: isOver ? 20 : 36)
                    .frame(maxWidth: 130, alignment: .trailing)
            }
            bar
        }
        .padding(16)
    }

    @ViewBuilder private var bar: some View {
        if isOver {
            Capsule().fill(Palette.line).frame(height: 4)
        } else {
            ProgressView(timerInterval: state.interval, countsDown: true) {
                EmptyView()
            } currentValueLabel: {
                EmptyView()
            }
            .progressViewStyle(.linear)
            .tint(Palette.text)
            .accessibilityHidden(true)
        }
    }
}

/// The time left, or the words for a rest that is over.
struct RestTime: View {
    let state: RestAttributes.ContentState
    let isOver: Bool
    let size: CGFloat

    var body: some View {
        Group {
            if isOver {
                Text(state.over)
            } else {
                Text(timerInterval: state.interval, countsDown: true)
            }
        }
        .font(AppFont.title(size))
        .foregroundStyle(Palette.text)
        .multilineTextAlignment(.trailing)
        .lineLimit(isOver ? 2 : 1)
        .minimumScaleFactor(0.6)
    }
}
#endif
