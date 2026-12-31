// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI
import WatchKit

enum WheelField: Hashable {
    case load
    case reps
}

/// A wheel of values: the Digital Crown turns the one in focus, a tap gives it the focus, a swipe turns it too.
/// Own drawing, because the wheel of the system has a green border that cannot take the colours of the app.
struct ValueWheel: View {
    let field: WheelField
    let label: String
    /// The options as written.
    let texts: [String]
    let index: Int
    let metrics: Metrics
    var focus: FocusState<WheelField?>.Binding
    let onSelect: @MainActor (Int) -> Void

    /// Points of a swipe for one step.
    private static let stepHeight: CGFloat = 16
    /// From this height on the values before and after are shown too.
    private static let neighbourHeight: CGFloat = 80

    @State private var crown = 0.0
    @State private var swiped = 0

    var body: some View {
        VStack(spacing: 2) {
            Text(label)
                .font(Metrics.text(metrics.label))
                .foregroundStyle(Palette.muted)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            box
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label)
        .accessibilityValue(text(index))
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: select(index + 1)
            case .decrement: select(index - 1)
            @unknown default: break
            }
        }
    }

    private var focused: Bool { focus.wrappedValue == field }

    private var box: some View {
        GeometryReader { space in
            VStack(spacing: 0) {
                if space.size.height >= Self.neighbourHeight { neighbour(index - 1) }
                Text(text(index))
                    .font(Metrics.title(metrics.digits))
                    .foregroundStyle(focused ? Palette.text : Palette.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.45)
                if space.size.height >= Self.neighbourHeight { neighbour(index + 1) }
            }
            .padding(.horizontal, 3)
            .frame(width: space.size.width, height: space.size.height)
            .background(focused ? Palette.panel : Color.clear, in: RoundedRectangle(cornerRadius: 14))
            .overlay {
                RoundedRectangle(cornerRadius: 14)
                    .strokeBorder(focused ? Palette.muted : Palette.line, lineWidth: focused ? 2 : 1)
            }
        }
        .contentShape(Rectangle())
        .focusable(true)
        .focused(focus, equals: field)
        .digitalCrownRotation($crown, from: 0, through: Double(max(texts.count - 1, 1)), by: 1,
                              sensitivity: .low, isContinuous: false, isHapticFeedbackEnabled: true)
        .digitalCrownAccessory(.hidden)
        .focusEffectDisabled()
        .onTapGesture { focus.wrappedValue = field }
        .gesture(swipe)
        .onChange(of: index, initial: true) { _, new in
            if Int(crown.rounded()) != new { crown = Double(new) }
        }
        .onChange(of: crown) { _, new in
            let turned = clamped(Int(new.rounded()))
            if turned != index { onSelect(turned) }
        }
    }

    /// Up for more, as the crown.
    private var swipe: some Gesture {
        DragGesture(minimumDistance: 6)
            .onChanged { drag in
                // Sideways it is one of the swipes of the whole screen.
                guard abs(drag.translation.height) > abs(drag.translation.width) else { return }
                focus.wrappedValue = field
                let steps = Int(-drag.translation.height / Self.stepHeight)
                guard steps != swiped else { return }
                let next = clamped(index + steps - swiped)
                swiped = steps
                if next != index {
                    WKInterfaceDevice.current().play(.click)
                    onSelect(next)
                }
            }
            .onEnded { _ in swiped = 0 }
    }

    private func neighbour(_ at: Int) -> some View {
        Text(texts.indices.contains(at) ? texts[at] : " ")
            .font(Metrics.title(metrics.digits * 0.45))
            .foregroundStyle(Palette.muted.opacity(0.6))
            .lineLimit(1)
    }

    private func text(_ at: Int) -> String {
        texts.indices.contains(at) ? texts[at] : Strings.noValue
    }

    private func clamped(_ at: Int) -> Int {
        min(max(at, 0), max(texts.count - 1, 0))
    }

    private func select(_ at: Int) {
        let next = clamped(at)
        if next != index { onSelect(next) }
    }
}
