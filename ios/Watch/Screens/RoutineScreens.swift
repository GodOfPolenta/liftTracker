// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The routine to start: "Start" at the bottom, the others behind the button above it.
struct RoutineHome: View {
    let routine: RoutineScreenState
    let metrics: Metrics
    let onStart: @MainActor (String) -> Void
    let onOthers: @MainActor () -> Void
    let onMore: @MainActor () -> Void

    var body: some View {
        VStack(spacing: 0) {
            VStack(spacing: 1) {
                if let line = routine.face.line { muted(line) }
                Text(routine.face.name)
                    .font(Metrics.title(metrics.name + 1))
                    .lineLimit(2)
                    .minimumScaleFactor(0.7)
                muted(routine.face.about)
            }
            .multilineTextAlignment(.center)
            .padding(.horizontal, metrics.side + 2)
            .frame(maxHeight: .infinity)
            .accessibilityElement(children: .combine)
            if routine.others.isEmpty {
                SmallButton(title: Strings.text("workout_more"), metrics: metrics, action: onMore)
            } else {
                SmallButton(title: Strings.text("routines_other"), metrics: metrics, action: onOthers)
            }
            GuardedButton(title: Strings.text("routines_start"), metrics: metrics) { onStart(routine.face.id) }
        }
        .padding(.top, metrics.topBand)
        .frame(maxWidth: .infinity)
    }

    private func muted(_ text: String) -> some View {
        Text(text)
            .font(Metrics.text(metrics.label + 1))
            .foregroundStyle(Palette.muted)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
    }
}

/// "Choose a routine": the others, and "More" last. The crown and the finger scroll it.
struct RoutineList: View {
    let routine: RoutineScreenState
    let metrics: Metrics
    let onPick: @MainActor (String) -> Void
    let onMore: @MainActor () -> Void

    var body: some View {
        ScrollView {
            VStack(spacing: 5) {
                Text(Strings.text("routines_choose"))
                    .font(Metrics.title(metrics.name))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                ForEach(routine.others) { other in
                    row(other.name, other.line) { onPick(other.id) }
                }
                row(Strings.text("workout_more"), nil, action: onMore)
            }
            .padding(.horizontal, metrics.side)
            .padding(.bottom, metrics.cornerRadius * 0.6)
        }
        // Under the clock, which stays: nothing runs into it.
        .clipped()
        .padding(.top, metrics.topBand)
    }

    private func row(_ name: String, _ line: String?, action: @escaping @MainActor () -> Void) -> some View {
        Button(action: { SwipeGuard.tap(action) }) {
            VStack(alignment: .leading, spacing: 0) {
                Text(name).font(Metrics.title(metrics.name))
                if let line {
                    Text(line)
                        .font(Metrics.text(metrics.label + 1))
                        .foregroundStyle(Palette.muted)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
            }
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .padding(.horizontal, 12)
            .padding(.vertical, 3)
            .background(Palette.panel, in: RoundedRectangle(cornerRadius: 14))
            .contentShape(Rectangle())
        }
        .buttonStyle(PressedStyle())
    }
}

/// Before the first routines arrive.
struct NoRoutines: View {
    let metrics: Metrics
    let onMore: @MainActor () -> Void

    var body: some View {
        VStack(spacing: 4) {
            VStack(spacing: 4) {
                Text(Strings.text("routines_none"))
                    .font(Metrics.title(metrics.name))
                    .lineLimit(2)
                Text(Strings.text("routines_none_text"))
                    .font(Metrics.text(metrics.label + 1))
                    .foregroundStyle(Palette.muted)
                    .minimumScaleFactor(0.7)
            }
            .multilineTextAlignment(.center)
            .padding(.horizontal, metrics.side + 2)
            .frame(maxHeight: .infinity)
            SmallButton(title: Strings.text("workout_more"), metrics: metrics, action: onMore)
                .padding(.bottom, metrics.buttonBottom)
        }
        .padding(.top, metrics.topBand)
        .frame(maxWidth: .infinity)
    }
}

/// The arrow at the top left, as in the apps of the system; the swipe to the right does the same.
struct BackButton: View {
    let metrics: Metrics
    let action: @MainActor () -> Void

    var body: some View {
        Button(action: { action() }) {
            Image(systemName: "chevron.left")
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(Palette.muted)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Strings.text("back"))
        // Clear of the rounded corner, in the middle of the band of the clock.
        .offset(x: metrics.cornerRadius * 0.6 - 15, y: metrics.topBand / 2 - 22)
    }
}
