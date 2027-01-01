// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI

/// A ring along the rounded edge of the display: the rest, emptying as it goes by, or the goal of cardio, filling up.
struct EdgeRing: View {
    let fraction: Double
    let cornerRadius: CGFloat
    let dimmed: Bool
    var color = Palette.text
    /// It takes the second that follows to reach `fraction`, so that it never stands still.
    var flows = false

    /// Any wider and it touches the time of day in the corner.
    private static let width: CGFloat = 3

    var body: some View {
        let edge = ScreenEdge(cornerRadius: cornerRadius - Self.width / 2)
        ZStack {
            edge.stroke(Palette.line, lineWidth: Self.width)
                .opacity(dimmed ? 0.6 : 1)
            edge.trim(from: 0, to: min(max(fraction, 0), 1))
                .stroke(dimmed ? Palette.muted.opacity(0.7) : color,
                        style: StrokeStyle(lineWidth: Self.width, lineCap: .round))
                .animation(flows ? .linear(duration: 1) : nil, value: fraction)
        }
        .padding(Self.width / 2)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// A rounded rectangle drawn clockwise from the middle of its top, so that a trim empties from there.
private struct ScreenEdge: Shape {
    let cornerRadius: CGFloat

    func path(in rect: CGRect) -> Path {
        let radius = min(cornerRadius, min(rect.width, rect.height) / 2)
        let topRight = CGPoint(x: rect.maxX, y: rect.minY)
        let bottomRight = CGPoint(x: rect.maxX, y: rect.maxY)
        let bottomLeft = CGPoint(x: rect.minX, y: rect.maxY)
        let topLeft = CGPoint(x: rect.minX, y: rect.minY)
        var path = Path()
        path.move(to: CGPoint(x: rect.midX, y: rect.minY))
        path.addArc(tangent1End: topRight, tangent2End: bottomRight, radius: radius)
        path.addArc(tangent1End: bottomRight, tangent2End: bottomLeft, radius: radius)
        path.addArc(tangent1End: bottomLeft, tangent2End: topLeft, radius: radius)
        path.addArc(tangent1End: topLeft, tangent2End: topRight, radius: radius)
        path.closeSubpath()
        return path
    }
}
