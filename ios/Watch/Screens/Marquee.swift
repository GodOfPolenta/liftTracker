// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI

/// One line of text, centred; one too long for its place moves to its end and back.
struct Marquee: View {
    let text: String
    let font: Font

    var body: some View {
        // Gives the height of the line.
        Text(text)
            .font(font)
            .lineLimit(1)
            .hidden()
            .frame(maxWidth: .infinity)
            .overlay {
                GeometryReader { box in
                    MovingText(text: text, font: font, room: box.size)
                        // A new text or place starts from the beginning.
                        .id("\(text)|\(box.size.width)")
                }
            }
            .clipped()
            .accessibilityElement()
            .accessibilityLabel(text)
    }
}

private struct MovingText: View {
    let text: String
    let font: Font
    let room: CGSize

    /// Points per second.
    private static let speed: CGFloat = 25

    @State private var width: CGFloat = 0
    @State private var atEnd = false

    var body: some View {
        let overflow = max(0, width - room.width)
        Text(text)
            .font(font)
            .lineLimit(1)
            .fixedSize()
            .background {
                GeometryReader { own in
                    Color.clear.onAppear { width = own.size.width }
                }
            }
            .offset(x: atEnd ? -overflow : 0)
            .frame(width: room.width, height: room.height, alignment: overflow > 0 ? .leading : .center)
            .onChange(of: overflow) { _, over in
                guard over > 0 else { return }
                withAnimation(.linear(duration: Double(over / Self.speed)).delay(1.5).repeatForever()) {
                    atEnd = true
                }
            }
    }
}
