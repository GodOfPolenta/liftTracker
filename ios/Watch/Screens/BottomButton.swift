// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The one button of the screen: a capsule across the bottom.
struct BottomButton: View {
    enum Face {
        case check
        case word(String)
    }

    let face: Face
    /// Grey, for taking something back.
    var quiet = false
    /// Grey with plain text, for leaving things as they are.
    var plain = false
    let metrics: Metrics
    let action: @MainActor () -> Void

    var body: some View {
        Button(action: { SwipeGuard.tap(action) }) {
            label
                .frame(maxWidth: .infinity)
                .frame(height: metrics.buttonHeight)
                .background(quiet || plain ? Palette.panel : Palette.action, in: Capsule())
                .foregroundStyle(plain ? Palette.text : quiet ? Palette.danger : Palette.onAction)
                .contentShape(Capsule())
        }
        .buttonStyle(PressedStyle())
        .padding(.horizontal, metrics.buttonSide)
        .padding(.bottom, metrics.buttonBottom)
    }

    @ViewBuilder
    private var label: some View {
        switch face {
        case .check:
            Image(systemName: "checkmark")
                .font(.system(size: metrics.buttonHeight * 0.5, weight: .bold))
                .accessibilityLabel(Strings.text("workout_confirm"))
        case .word(let word):
            Text(word)
                .font(Metrics.title(metrics.name + 2))
                .lineLimit(1)
        }
    }
}

/// The button at the bottom for what cannot be taken back: a tap in the moment after it appears does nothing.
struct GuardedButton: View {
    let title: String
    let metrics: Metrics
    let action: @MainActor () -> Void

    @State private var shown = ContinuousClock.now

    var body: some View {
        BottomButton(face: .word(title), metrics: metrics) {
            if shown.duration(to: .now) >= .milliseconds(tapGuardMs) { action() }
        }
        .onAppear { shown = .now }
    }
}

/// A smaller choice above the button at the bottom. Drawn 32 high; what can be tapped is 44.
struct SmallButton: View {
    let title: String
    let metrics: Metrics
    let action: @MainActor () -> Void

    var body: some View {
        Button(action: { SwipeGuard.tap(action) }) {
            Text(title)
                .font(Metrics.text(metrics.status))
                .lineLimit(1)
                .padding(.horizontal, 18)
                .frame(height: 32)
                .background(Palette.panel, in: Capsule())
                .frame(minWidth: 88, minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(PressedStyle())
    }
}

struct PressedStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.opacity(configuration.isPressed ? 0.7 : 1)
    }
}

/// Confirm, which for a moment after it is Undo.
struct ConfirmButton: View {
    let undo: UndoButton
    let metrics: Metrics
    let onConfirm: @MainActor () -> Void
    let onUndo: @MainActor () -> Void

    var body: some View {
        BottomButton(
            face: undo == .none ? .check : .word(Strings.text("workout_undo")),
            quiet: undo != .none,
            metrics: metrics
        ) {
            switch undo {
            case .none: onConfirm()
            case .ready: onUndo()
            case .locked: break
            }
        }
    }
}
