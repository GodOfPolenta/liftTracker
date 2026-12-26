// SPDX-License-Identifier: AGPL-3.0-or-later
import ActivityKit
import SwiftUI
import WidgetKit

@main
struct LiftTrackerWidgets: WidgetBundle {
    var body: some Widget {
        RestLiveActivity()
    }
}

/// The running rest on the Lock Screen and in the Dynamic Island (docs/ios.md).
struct RestLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestAttributes.self) { context in
            RestActivityView(state: context.state, isOver: context.isStale)
                .activityBackgroundTint(Palette.background)
                .activitySystemActionForegroundColor(Palette.text)
                .widgetURL(RestAttributes.openURL)
        } dynamicIsland: { context in
            // The Dynamic Island is always black.
            DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) {
                    RestActivityView(state: context.state, isOver: context.isStale)
                        .environment(\.colorScheme, .dark)
                }
            } compactLeading: {
                RestRing(state: context.state, isOver: context.isStale)
            } compactTrailing: {
                RestTime(state: context.state, isOver: context.isStale, size: 15)
                    .frame(maxWidth: 52)
                    .environment(\.colorScheme, .dark)
            } minimal: {
                RestRing(state: context.state, isOver: context.isStale)
            }
            .widgetURL(RestAttributes.openURL)
        }
    }
}

/// The edge of the watch, small: it empties as the rest goes by.
private struct RestRing: View {
    let state: RestAttributes.ContentState
    let isOver: Bool

    var body: some View {
        Group {
            if isOver {
                Image(systemName: "checkmark").accessibilityLabel(state.over)
            } else {
                ProgressView(timerInterval: state.interval, countsDown: true) {
                    EmptyView()
                } currentValueLabel: {
                    EmptyView()
                }
                .progressViewStyle(.circular)
                .accessibilityHidden(true)
            }
        }
        .tint(Palette.text)
        .foregroundStyle(Palette.text)
        .environment(\.colorScheme, .dark)
    }
}
